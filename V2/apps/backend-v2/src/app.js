'use strict';

const express = require('express');
const { randomUUID } = require('node:crypto');
const { version } = require('../package.json');
const { createProblemDetails } = require('@esl-v2/shared-contracts');
const helmet = require('helmet');
const { pool } = require('./db/pool');
const { demoProviderRegistry } = require('./adapters/simulated-providers');
const { createDemoRouter } = require('./demo/demo.routes');
const { createDefaultProductionRegistry } = require('./bootstrap/default-production-registry');
const { createProvisioningRouter } = require('./production/provisioning.routes');
const { createProvisioningService } = require('./production/provisioning.service');
const { createSecretStore } = require('./adapters/connection-secrets');
const { getPrisma } = require('./db/prisma');
const { createCors } = require('./security/cors');
const { createMetrics } = require('./observability/metrics');
const { createReconciliationService } = require('./production/reconciliation.service');
const { createOutboxWorker } = require('./production/outbox.worker');
const { createSimulatorBindingService } = require('./demo/simulator-bindings');
const { createAuthService } = require('./auth/auth.service');
const { createAuthRouter } = require('./auth/auth.routes');
const { createAuthenticationMiddleware, requireRoles } = require('./auth/auth.middleware');
const { createUserService } = require('./users/users.service');
const { createUserRouters } = require('./users/users.routes');
const { createOperationsRouter } = require('./operations/operations.routes');
const { createProductSyncService } = require('./production/product-sync.service');
const { createEmailService } = require('./email/email.service');
const { createEmailRouter } = require('./email/email.routes');
const { createSnsPublisher } = require('./notifications/sns-publisher');
const { createNotificationService } = require('./notifications/notification.service');
const { createNotificationsRouter } = require('./notifications/notifications.routes');
const { assertRuntimeSchema } = require('./db/schema-health');
const { createResourceAssignmentService } = require('./production/resource-assignment.service');
const { createResourceAssignmentRouter } = require('./production/resource-assignment.routes');
const { createAsyncImportService } = require('./production/async-import.service');
const { createAsyncImportRouter } = require('./production/async-import.routes');
const { createLifecycleService } = require('./production/lifecycle.service');
const { createLifecycleRouter } = require('./production/lifecycle.routes');
const { createOperationalHealth } = require('./observability/operational-health');
const { createPriceService } = require('./prices/price.service');
const { createPriceListService } = require('./prices/price-list.service');
const { createPromotionService } = require('./promotions/promotion.service');
const { createPriceScheduleService } = require('./price-scheduler/price-schedule.service');
const { createPriceBulkUpdateService } = require('./price-import/price-bulk-update.service');
const { createPricePublicationService } = require('./price-publication/price-publication.service');
const { createPricesRouter } = require('./prices/prices.routes');
const { createPricingIdempotency } = require('./prices/idempotency');
const { createAiAdminService } = require('./ai/ai-admin.service');
const { createAiAdminRouter } = require('./ai/ai-admin.routes');
const { createAiChatService } = require('./ai/ai-chat.service');
const { createAiChatRouter } = require('./ai/ai-chat.routes');

function createApp({
  database = pool,
  demoMode = process.env.V2_DEMO_MODE === 'true',
  providerRegistry = demoProviderRegistry,
  productionRegistry = createDefaultProductionRegistry({ database, demoMode }),
  jwtSecret = process.env.V2_JWT_SECRET,
  jwtExpiresIn = process.env.V2_JWT_EXPIRES_IN ?? '8h',
  emailService: providedEmailService = null,
  snsPublisher: providedSnsPublisher = null,
  notificationService: providedNotificationService = null,
} = {}) {
  const snsPublisher = providedSnsPublisher ?? createSnsPublisher();
  let notificationService = providedNotificationService;
  const emailService = providedEmailService ?? createEmailService({
    database,
    onDeliveryFailure: ({ jobId, correlationId, errorCode, state }) => notificationService?.publishOperational?.({
      type: 'email.delivery_failed',
      eventId: jobId,
      correlationId,
      data: { operationStatus: state === 'unknown' ? 'delivery_unknown' : 'delivery_failed', errorCode },
    }),
  });
  notificationService ??= createNotificationService({ database, emailService, snsPublisher });
  const app = express();
  const aiAssistantExperimental = process.env.V2_AI_ASSISTANT_EXPERIMENTAL === 'true';
  const aiAssistantSupport = aiAssistantExperimental && process.env.V2_ALLOW_ADMIN_SUPPORT_MODE === 'true';
  const metrics = createMetrics();
  app.locals.metrics = metrics;
  app.locals.email = emailService;
  app.locals.notifications = notificationService;
  app.get('/api/v2/metrics', metrics.handler(process.env.V2_METRICS_TOKEN, () => app.locals.operational?.snapshot()));
  app.disable('x-powered-by');
  // Behind Nginx set V2_TRUST_PROXY (e.g. "loopback" or "1") so rate limits use the real client IP.
  const trustProxy = process.env.V2_TRUST_PROXY?.trim();
  if (trustProxy) {
    app.set('trust proxy', /^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy === 'true' ? true : trustProxy);
  }
  app.use(helmet());
  app.use(createCors());
  app.use(metrics.middleware);
  app.use((request, response, next) => {
    const suppliedId = request.get('x-correlation-id');
    const correlationId = suppliedId && /^[A-Za-z0-9._:-]{1,120}$/.test(suppliedId)
      ? suppliedId
      : randomUUID();

    request.correlationId = correlationId;
    response.set('x-correlation-id', correlationId);
    next();
  });
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/v2', (request, response) => {
    response.json({
      success: true,
      data: {
        name: 'esl-backend-v2',
        version,
      },
      requestId: request.correlationId,
    });
  });

  app.get('/api/v2/health', (request, response) => {
    response.status(200).json({
      status: 'ok',
      service: 'backend-v2',
      correlationId: request.correlationId,
      features: { aiAssistant: aiAssistantExperimental && Boolean(authService), aiAssistantSupport: aiAssistantSupport && Boolean(authService) },
    });
  });

  app.get('/api/v2/ready', async (request, response) => {
    try {
      if (!database) throw new Error('Database is not configured.');
      await database.query('SELECT 1');
      if (app.locals.productSync) await assertRuntimeSchema(database);
      response.status(200).json({
        status: 'ready',
        database: 'ok',
        correlationId: request.correlationId,
      });
    } catch (error) {
      const problem = createProblemDetails({
        status: 503,
        code: error.code === 'DATABASE_SCHEMA_OUTDATED' ? error.code : 'DATABASE_UNAVAILABLE',
        title: error.code === 'DATABASE_SCHEMA_OUTDATED' ? 'Database migrations are required' : 'Database unavailable',
        correlationId: request.correlationId,
      });

      response.status(problem.status).type('application/problem+json').json(problem);
    }
  });

  const authService = database && jwtSecret
    ? createAuthService({ database, jwtSecret, expiresIn: jwtExpiresIn, demoMode, notifications: notificationService })
    : null;
  const authenticate = authService ? createAuthenticationMiddleware({ jwtSecret, database }) : null;
  app.locals.authService = authService;
  let priceService = null;
  let promotionService = null;
  let priceScheduleService = null;
  let priceListService = null;
  let priceBulkUpdateService = null;
  let pricePublicationService = null;
  let pricingIdempotency = null;

  if (authService && authenticate) {
    promotionService = createPromotionService({ database });
    priceService = createPriceService({ database, promotionService });
    priceListService = createPriceListService({ database });
    priceScheduleService = createPriceScheduleService({ database, priceService });
    priceBulkUpdateService = createPriceBulkUpdateService({ database, priceService });
    pricePublicationService = createPricePublicationService({ database, priceService });
    pricingIdempotency = createPricingIdempotency({ database });
    app.locals.prices = {
      priceService, priceListService, promotionService, priceScheduleService,
      priceBulkUpdateService, pricePublicationService,
      pricingIdempotency,
    };
    app.locals.priceScheduleService = priceScheduleService;
  }

  if (authService && authenticate) {
    app.use('/api/v2/admin/mail', createEmailRouter({ service: emailService, authenticate, authorizeAdmin: requireRoles('platform_admin') }));
    if (aiAssistantExperimental) {
      const aiAdmin = createAiAdminService({ database });
      const aiChat = createAiChatService({ database, priceService,
        getProductSync: () => app.locals.productSync, getOperationalHealth: () => app.locals.operational });
      app.use('/api/v2/admin/ai', createAiAdminRouter({ service: aiAdmin, authenticate, authorizeAdmin: requireRoles('platform_admin') }));
      app.use('/api/v2/customer/assistant', createAiChatRouter({ service: aiChat, adminService: aiAdmin, database, authenticate, authorize: requireRoles('customer'), mode: 'customer' }));
      app.use('/api/v2/admin/assistant', createAiChatRouter({ service: aiChat, adminService: aiAdmin, database, authenticate, authorize: requireRoles('platform_admin'), mode: 'platform' }));
      if (aiAssistantSupport) {
        app.use('/api/v2/admin/ai/companies/:companyId/assistant', createAiChatRouter({ service: aiChat, adminService: aiAdmin, database, authenticate, authorize: requireRoles('platform_admin'), mode: 'support' }));
      }
    }
    app.use('/api/v2/auth', createAuthRouter({ service: authService, authenticate, notifications: notificationService }));
    app.use('/api/v2/auth/notifications', createNotificationsRouter({ service: notificationService, authenticate }));
    const users = createUserRouters({
      service: createUserService(database, notificationService), authenticate, authorizeAdmin: requireRoles('platform_admin'),
    });
    app.use('/api/v2/admin/users', users.admin);
    app.use('/api/v2/auth/password', users.account);
  }

  if (demoMode) {
    if (!authService || !authenticate) {
      throw new Error('V2_JWT_SECRET is required when V2_DEMO_MODE is enabled.');
    }

    app.use('/api/v2', createDemoRouter({
      database,
      registry: providerRegistry,
      authenticate,
      authorizeAdmin: requireRoles('platform_admin'),
      authorizeCustomer: requireRoles('customer'),
      priceService,
      pricingIdempotency,
    }));
  } else if (productionRegistry) {
    if (!authService || !authenticate) {
      throw new Error('V2_JWT_SECRET is required to serve production routes.');
    }

    const productSync = createProductSyncService({ database, registry: productionRegistry });
    priceService?.setProductSync(productSync);
    priceService?.setPricePublication(pricePublicationService);
    pricePublicationService?.setProductSync(productSync);
    const reconciliation = createReconciliationService({ database, registry: productionRegistry, productSync });
    app.locals.productSync = productSync;
    app.locals.operational = createOperationalHealth({ database, metrics });
    app.get('/api/v2/admin/observability', authenticate, requireRoles('platform_admin'), async (request, response, next) => {
      try { response.json(await app.locals.operational.snapshot()); } catch (error) { next(error); }
    });
    const imports = createAsyncImportService({ database, productSync, notifications: notificationService });
    app.locals.imports = imports;
    app.use('/api/v2/admin/companies/:companyId/imports', createAsyncImportRouter({
      service: imports, authenticate, authorizeAdmin: requireRoles('platform_admin'), notifications: notificationService,
    }));
    const resourceAssignments = createResourceAssignmentService({ database, registry: productionRegistry, notifications: notificationService });
    app.locals.resourceAssignments = resourceAssignments;
    app.use('/api/v2/admin/companies/:companyId/label-resource-assignments', createResourceAssignmentRouter({ service: resourceAssignments, authenticate, authorizeAdmin: requireRoles('platform_admin') }));
    app.locals.reconciliation = reconciliation;
    app.use('/api/v2/admin', createLifecycleRouter({
      service: createLifecycleService({ database, notifications: notificationService }),
      authenticate,
      authorizeAdmin: requireRoles('platform_admin'),
    }));
    app.use('/api/v2/admin', createProvisioningRouter({
      database,
      reconciliation,
      productSync,
      service: createProvisioningService({
        prisma: getPrisma(),
        secretStore: createSecretStore({ prisma: getPrisma() }),
        registry: productionRegistry,
        productSync,
      }),
      authenticate,
      authorizeAdmin: requireRoles('platform_admin'),
      priceService,
      pricingIdempotency,
    }));
    const asyncOperations = process.env.V2_ASYNC_OPERATIONS === 'true';
    const bindingService = createSimulatorBindingService({ database, registry: productionRegistry, mode: 'production', outbox: asyncOperations, productSync });
    if (asyncOperations) {
      app.locals.outbox = createOutboxWorker({
        database, bindings: bindingService,
        notifications: notificationService,
        onEvent: (event) => metrics.inc('esl_v2_outbox_events_total', { event }),
      });
      app.locals.outboxHealth = {
        workerRunning: false,
        intervalMs: null,
        lastRunAt: null,
        lastSuccessAt: null,
        lastErrorCode: null,
      };
    }
    app.use('/api/v2', createDemoRouter({
      database,
      registry: productionRegistry,
      bindingService,
      authenticate,
      authorizeAdmin: requireRoles('platform_admin'),
      authorizeCustomer: requireRoles('customer'),
      mode: 'production',
      allowSupportMode: process.env.V2_ALLOW_ADMIN_SUPPORT_MODE === 'true',
      productSync,
      priceService,
      pricingIdempotency,
    }));
  }

  if (authService && authenticate && priceService) {
    app.use('/api/v2', createPricesRouter({
      authenticate,
      priceService,
      priceListService,
      promotionService,
      priceScheduleService,
      priceBulkUpdateService,
      pricePublicationService,
      pricingIdempotency,
    }));
    app.use('/api/v2/admin/operations', createOperationsRouter({
      database,
      authenticate,
      authorizeAdmin: requireRoles('platform_admin'),
      reconciliation: app.locals.reconciliation,
      queue: app.locals.outbox,
      queueHealth: app.locals.outboxHealth,
    }));
  }

  app.use((request, response) => {
    const problem = createProblemDetails({
      status: 404,
      code: 'RESOURCE_NOT_FOUND',
      title: 'Resource not found',
      instance: request.originalUrl,
      correlationId: request.correlationId,
    });

    response.status(problem.status).type('application/problem+json').json(problem);
  });

  app.use((error, request, response, next) => {
    if (response.headersSent) return next(error);

    console.error('V2 request failed', {
      correlationId: request.correlationId,
      name: error.name,
      code: error.code,
    });

    const status = [400, 401, 403, 404, 409, 413, 415, 422, 429].includes(error.status) ? error.status : 500;
    const defaults = {
      400: { code: 'INVALID_REQUEST', title: 'Invalid request' },
      401: { code: 'AUTH_MISSING_TOKEN', title: 'Authentication required' },
      403: { code: 'AUTH_FORBIDDEN', title: 'Insufficient role' },
      404: { code: 'RESOURCE_NOT_FOUND', title: 'Resource not found' },
      409: { code: 'REQUEST_CONFLICT', title: 'Request conflict' },
      413: { code: 'REQUEST_TOO_LARGE', title: 'Request too large' },
      415: { code: 'CONTENT_ENCODING_UNSUPPORTED', title: 'Unsupported content encoding' },
      422: { code: 'INVALID_REQUEST', title: 'Request cannot be processed' },
      429: { code: 'RATE_LIMITED', title: 'Too many requests' },
    }[status];
    const problem = createProblemDetails({
      status,
      code: status === 500 ? 'INTERNAL_ERROR' : error.code ?? defaults.code,
      title: status === 500 ? 'Internal server error' : error.title ?? defaults.title,
      detail: status === 500 ? undefined : error.detail ?? error.message,
      correlationId: request.correlationId,
    });

    response.status(problem.status).type('application/problem+json').json(problem);
  });

  return app;
}

const app = createApp();

module.exports = { app, createApp };