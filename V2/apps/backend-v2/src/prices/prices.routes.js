'use strict';

const { Router } = require('express');
const { createProblemDetails } = require('@esl-v2/shared-contracts');
const { DomainError } = require('./errors');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function sendProblem(request, response, status, code, title, detail) {
  const problem = createProblemDetails({
    status,
    code,
    title,
    detail,
    instance: request.originalUrl,
    correlationId: request.correlationId,
  });
  response.status(status).type('application/problem+json').json(problem);
}

function parsePagination(request) {
  const limit = request.query.limit === undefined ? 100 : Number(request.query.limit);
  const offset = request.query.offset === undefined ? 0 : Number(request.query.offset);
  if (!Number.isInteger(limit) || limit < 1 || limit > 500 || !Number.isInteger(offset) || offset < 0) {
    throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', 'Pagination parameters are invalid.');
  }
  return { limit, offset };
}

function createCompanyAuthorizer() {
  return function ensureCompanyAccess(request, response, next) {
    const { companyId } = request.params;
    if (!UUID.test(companyId)) {
      return sendProblem(request, response, 400, 'INVALID_REQUEST', 'Invalid request', 'companyId must be a UUID.');
    }
    const role = request.auth?.role;
    if (!role) return sendProblem(request, response, 401, 'AUTH_MISSING_TOKEN', 'Authentication required');
    if (!['platform_admin', 'customer'].includes(role)) return sendProblem(request, response, 403, 'AUTH_FORBIDDEN', 'Insufficient role');
    if (role === 'customer' && request.auth.companyId !== companyId) {
      return sendProblem(request, response, 403, 'TENANT_ACCESS_DENIED', 'Company access denied');
    }
    return next();
  };
}

function guardForbiddenScopeOverrides(request, response, next) {
  const body = request.body ?? {};
  const forbidden = ['company_id', 'companyId', 'connection_id', 'connectionId'];
  const key = forbidden.find((name) => Object.hasOwn(body, name));
  if (key) {
    return sendProblem(request, response, 403, 'TENANT_SCOPE_OVERRIDE_FORBIDDEN', 'Tenant scope override is forbidden', `${key} cannot be provided by clients.`);
  }
  return next();
}

function createPricesRouter({
  authenticate,
  priceService,
  priceListService,
  promotionService,
  priceScheduleService,
  priceBulkUpdateService,
  pricePublicationService,
  pricingIdempotency,
}) {
  const router = Router();
  const authorizeCompany = createCompanyAuthorizer();
  const idempotency = pricingIdempotency ?? { execute: ({ action }) => action() };
  router.use(authenticate);

  router.get('/companies/:companyId/prices', authorizeCompany, async (request, response, next) => {
    try {
      const rows = await priceService.listPrices({
        companyId: request.params.companyId,
        storeId: request.query.storeId,
        productId: request.query.productId,
        asOf: request.query.asOf ?? null,
        includeInactive: request.query.includeInactive === 'true',
      });
      response.json({ prices: rows });
    } catch (error) { next(error); }
  });

  router.post('/companies/:companyId/prices', authorizeCompany, guardForbiddenScopeOverrides, async (request, response, next) => {
    try {
      const result = await idempotency.execute({
        companyId: request.params.companyId, request, operation: 'create-price',
        action: async () => {
          const price = await priceService.createPrice({
            companyId: request.params.companyId,
            actorUserId: request.auth.sub,
            data: request.body ?? {},
          });
          return { status: 201, body: { price } };
        },
      });
      response.status(result.status).json(result.body);
    } catch (error) { next(error); }
  });

  router.patch('/companies/:companyId/prices/:priceId', authorizeCompany, guardForbiddenScopeOverrides, async (request, response, next) => {
    try {
      if (!UUID.test(request.params.priceId)) return sendProblem(request, response, 400, 'INVALID_REQUEST', 'Invalid request', 'priceId must be a UUID.');
      const result = await idempotency.execute({
        companyId: request.params.companyId, request, operation: `update-price:${request.params.priceId}`,
        action: async () => {
          const price = await priceService.updatePrice({
            companyId: request.params.companyId,
            priceId: request.params.priceId,
            actorUserId: request.auth.sub,
            patch: request.body ?? {},
          });
          return { status: 200, body: { price } };
        },
      });
      response.status(result.status).json(result.body);
    } catch (error) { next(error); }
  });

  router.get('/companies/:companyId/prices/:priceId/history', authorizeCompany, async (request, response, next) => {
    try {
      if (!UUID.test(request.params.priceId)) return sendProblem(request, response, 400, 'INVALID_REQUEST', 'Invalid request', 'priceId must be a UUID.');
      const history = await priceService.priceHistory({
        companyId: request.params.companyId,
        priceId: request.params.priceId,
      });
      response.json({ history });
    } catch (error) { next(error); }
  });

  router.get('/companies/:companyId/products/:productId/effective-price', authorizeCompany, async (request, response, next) => {
    try {
      if (!UUID.test(request.params.productId)) return sendProblem(request, response, 400, 'INVALID_REQUEST', 'Invalid request', 'productId must be a UUID.');
      if (request.query.storeId && !UUID.test(request.query.storeId)) return sendProblem(request, response, 400, 'INVALID_REQUEST', 'Invalid request', 'storeId must be a UUID.');
      const effective = await priceService.resolveEffectivePrice({
        companyId: request.params.companyId,
        productId: request.params.productId,
        storeId: request.query.storeId ?? null,
        channel: request.query.channel ?? null,
        effectiveAt: request.query.effectiveAt ?? new Date().toISOString(),
        priceType: request.query.priceType ?? 'regular',
      });
      response.json({ effective });
    } catch (error) { next(error); }
  });

  router.post('/companies/:companyId/prices/bulk', authorizeCompany, guardForbiddenScopeOverrides, async (request, response, next) => {
    try {
      const result = await idempotency.execute({
        companyId: request.params.companyId, request, operation: 'bulk-price',
        action: async () => ({
          status: 200,
          body: await priceBulkUpdateService.previewOrCommit({
            companyId: request.params.companyId,
            actorUserId: request.auth.sub,
            payload: request.body ?? {},
          }),
        }),
      });
      response.status(result.status).json(result.body);
    } catch (error) { next(error); }
  });

  router.post('/companies/:companyId/prices/scheduled', authorizeCompany, guardForbiddenScopeOverrides, async (request, response, next) => {
    try {
      const result = await idempotency.execute({
        companyId: request.params.companyId, request, operation: 'schedule-price',
        action: async () => {
          const scheduled = await priceScheduleService.schedule({
            companyId: request.params.companyId,
            actorUserId: request.auth.sub,
            payload: request.body ?? {},
          });
          return { status: 201, body: { scheduled } };
        },
      });
      response.status(result.status).json(result.body);
    } catch (error) { next(error); }
  });

  router.get('/companies/:companyId/prices/scheduled', authorizeCompany, async (request, response, next) => {
    try {
      const { limit, offset } = parsePagination(request);
      const schedules = await priceScheduleService.listSchedules({
        companyId: request.params.companyId,
        status: request.query.status ?? null,
        limit,
        offset,
      });
      response.json({ schedules, limit, offset });
    } catch (error) { next(error); }
  });

  router.post('/companies/:companyId/prices/scheduled/:scheduleId/retry', authorizeCompany, async (request, response, next) => {
    try {
      if (!UUID.test(request.params.scheduleId)) return sendProblem(request, response, 400, 'INVALID_REQUEST', 'Invalid request', 'scheduleId must be a UUID.');
      const scheduled = await priceScheduleService.retryFailed({
        companyId: request.params.companyId,
        scheduleId: request.params.scheduleId,
      });
      response.json({ scheduled });
    } catch (error) { next(error); }
  });

  router.post('/companies/:companyId/prices/scheduled/:scheduleId/cancel', authorizeCompany, async (request, response, next) => {
    try {
      if (!UUID.test(request.params.scheduleId)) return sendProblem(request, response, 400, 'INVALID_REQUEST', 'Invalid request', 'scheduleId must be a UUID.');
      const scheduled = await priceScheduleService.cancel({
        companyId: request.params.companyId,
        scheduleId: request.params.scheduleId,
      });
      response.json({ scheduled });
    } catch (error) { next(error); }
  });

  router.get('/companies/:companyId/price-lists', authorizeCompany, async (request, response, next) => {
    try {
      const priceLists = await priceListService.listPriceLists({ companyId: request.params.companyId });
      response.json({ priceLists });
    } catch (error) { next(error); }
  });

  router.post('/companies/:companyId/price-lists', authorizeCompany, guardForbiddenScopeOverrides, async (request, response, next) => {
    try {
      const result = await idempotency.execute({
        companyId: request.params.companyId, request, operation: 'create-price-list',
        action: async () => ({
          status: 201,
          body: {
            priceList: await priceListService.createPriceList({
              companyId: request.params.companyId,
              data: request.body ?? {},
              actor: { id: request.auth.sub, role: request.auth.role },
              context: { ip: request.ip, userAgent: request.get('user-agent'), correlationId: request.correlationId },
            }),
          },
        }),
      });
      response.status(result.status).json(result.body);
    } catch (error) { next(error); }
  });

  router.post('/companies/:companyId/price-lists/:priceListId/items', authorizeCompany, guardForbiddenScopeOverrides, async (request, response, next) => {
    try {
      if (!UUID.test(request.params.priceListId)) return sendProblem(request, response, 400, 'INVALID_REQUEST', 'Invalid request', 'priceListId must be a UUID.');
      const result = await idempotency.execute({
        companyId: request.params.companyId, request, operation: `create-price-list-item:${request.params.priceListId}`,
        action: async () => ({
          status: 201,
          body: {
            item: await priceListService.createItem({
              companyId: request.params.companyId,
              priceListId: request.params.priceListId,
              data: request.body ?? {},
              actor: { id: request.auth.sub, role: request.auth.role },
              context: { ip: request.ip, userAgent: request.get('user-agent'), correlationId: request.correlationId },
            }),
          },
        }),
      });
      response.status(result.status).json(result.body);
    } catch (error) { next(error); }
  });

  router.post('/companies/:companyId/price-lists/:priceListId/assignments', authorizeCompany, guardForbiddenScopeOverrides, async (request, response, next) => {
    try {
      if (!UUID.test(request.params.priceListId)) return sendProblem(request, response, 400, 'INVALID_REQUEST', 'Invalid request', 'priceListId must be a UUID.');
      const result = await idempotency.execute({
        companyId: request.params.companyId, request, operation: `create-price-list-assignment:${request.params.priceListId}`,
        action: async () => ({
          status: 201,
          body: {
            assignment: await priceListService.createAssignment({
              companyId: request.params.companyId,
              priceListId: request.params.priceListId,
              data: request.body ?? {},
              actor: { id: request.auth.sub, role: request.auth.role },
              context: { ip: request.ip, userAgent: request.get('user-agent'), correlationId: request.correlationId },
            }),
          },
        }),
      });
      response.status(result.status).json(result.body);
    } catch (error) { next(error); }
  });

  router.patch('/companies/:companyId/price-lists/:priceListId/status', authorizeCompany, guardForbiddenScopeOverrides, async (request, response, next) => {
    try {
      if (!UUID.test(request.params.priceListId)) return sendProblem(request, response, 400, 'INVALID_REQUEST', 'Invalid request', 'priceListId must be a UUID.');
      const result = await idempotency.execute({
        companyId: request.params.companyId, request, operation: `price-list-status:${request.params.priceListId}`,
        action: async () => ({
          status: 200,
          body: {
            priceList: await priceListService.setListStatus({
              companyId: request.params.companyId,
              priceListId: request.params.priceListId,
              status: request.body?.status,
              reason: request.body?.reason ?? null,
              actor: { id: request.auth.sub, role: request.auth.role },
              context: { ip: request.ip, userAgent: request.get('user-agent'), correlationId: request.correlationId },
            }),
          },
        }),
      });
      response.status(result.status).json(result.body);
    } catch (error) { next(error); }
  });

  router.patch('/companies/:companyId/price-lists/:priceListId/items/:itemId/status', authorizeCompany, guardForbiddenScopeOverrides, async (request, response, next) => {
    try {
      if (!UUID.test(request.params.priceListId) || !UUID.test(request.params.itemId)) return sendProblem(request, response, 400, 'INVALID_REQUEST', 'Invalid request', 'priceListId and itemId must be UUIDs.');
      const result = await idempotency.execute({
        companyId: request.params.companyId, request, operation: `price-list-item-status:${request.params.itemId}`,
        action: async () => ({
          status: 200,
          body: {
            item: await priceListService.setItemStatus({
              companyId: request.params.companyId,
              priceListId: request.params.priceListId,
              itemId: request.params.itemId,
              status: request.body?.status,
              reason: request.body?.reason ?? null,
              actor: { id: request.auth.sub, role: request.auth.role },
              context: { ip: request.ip, userAgent: request.get('user-agent'), correlationId: request.correlationId },
            }),
          },
        }),
      });
      response.status(result.status).json(result.body);
    } catch (error) { next(error); }
  });

  router.patch('/companies/:companyId/price-lists/:priceListId/assignments/:assignmentId/status', authorizeCompany, guardForbiddenScopeOverrides, async (request, response, next) => {
    try {
      if (!UUID.test(request.params.priceListId) || !UUID.test(request.params.assignmentId)) return sendProblem(request, response, 400, 'INVALID_REQUEST', 'Invalid request', 'priceListId and assignmentId must be UUIDs.');
      const result = await idempotency.execute({
        companyId: request.params.companyId, request, operation: `price-list-assignment-status:${request.params.assignmentId}`,
        action: async () => ({
          status: 200,
          body: {
            assignment: await priceListService.setAssignmentStatus({
              companyId: request.params.companyId,
              priceListId: request.params.priceListId,
              assignmentId: request.params.assignmentId,
              status: request.body?.status,
              reason: request.body?.reason ?? null,
              actor: { id: request.auth.sub, role: request.auth.role },
              context: { ip: request.ip, userAgent: request.get('user-agent'), correlationId: request.correlationId },
            }),
          },
        }),
      });
      response.status(result.status).json(result.body);
    } catch (error) { next(error); }
  });

  router.get('/companies/:companyId/price-lists/:priceListId/history', authorizeCompany, async (request, response, next) => {
    try {
      if (!UUID.test(request.params.priceListId)) return sendProblem(request, response, 400, 'INVALID_REQUEST', 'Invalid request', 'priceListId must be a UUID.');
      const history = await priceListService.history({
        companyId: request.params.companyId,
        priceListId: request.params.priceListId,
      });
      response.json({ history });
    } catch (error) { next(error); }
  });

  router.get('/companies/:companyId/promotions', authorizeCompany, async (request, response, next) => {
    try {
      const promotions = await promotionService.listPromotions({
        companyId: request.params.companyId,
        storeId: request.query.storeId ?? null,
        productId: request.query.productId ?? null,
        activeAt: request.query.activeAt ?? null,
        status: request.query.status ?? null,
      });
      response.json({ promotions });
    } catch (error) { next(error); }
  });

  router.get('/companies/:companyId/promotions/:promotionId/history', authorizeCompany, async (request, response, next) => {
    try {
      if (!UUID.test(request.params.promotionId)) return sendProblem(request, response, 400, 'INVALID_REQUEST', 'Invalid request', 'promotionId must be a UUID.');
      const history = await promotionService.promotionHistory({
        companyId: request.params.companyId,
        promotionId: request.params.promotionId,
      });
      response.json({ history });
    } catch (error) { next(error); }
  });

  router.patch('/companies/:companyId/promotions/:promotionId/status', authorizeCompany, guardForbiddenScopeOverrides, async (request, response, next) => {
    try {
      if (!UUID.test(request.params.promotionId)) return sendProblem(request, response, 400, 'INVALID_REQUEST', 'Invalid request', 'promotionId must be a UUID.');
      const result = await idempotency.execute({
        companyId: request.params.companyId,
        request,
        operation: `promotion-status:${request.params.promotionId}`,
        action: async () => ({
          status: 200,
          body: {
            promotion: await promotionService.setPromotionStatus({
              companyId: request.params.companyId,
              promotionId: request.params.promotionId,
              status: request.body?.status,
              reason: request.body?.reason ?? null,
              actor: { id: request.auth.sub, role: request.auth.role },
              context: {
                ip: request.ip,
                userAgent: request.get('user-agent'),
                correlationId: request.correlationId,
              },
            }),
          },
        }),
      });
      response.status(result.status).json(result.body);
    } catch (error) { next(error); }
  });

  router.post('/companies/:companyId/promotions', authorizeCompany, guardForbiddenScopeOverrides, async (request, response, next) => {
    try {
      const result = await idempotency.execute({
        companyId: request.params.companyId, request, operation: 'create-promotion',
        action: async () => {
          const promotion = await promotionService.createPromotion({
            companyId: request.params.companyId,
            actorUserId: request.auth.sub,
            data: request.body ?? {},
          });
          return { status: 201, body: { promotion } };
        },
      });
      response.status(result.status).json(result.body);
    } catch (error) { next(error); }
  });

  router.post('/companies/:companyId/prices/:priceId/publish', authorizeCompany, guardForbiddenScopeOverrides, async (request, response, next) => {
    try {
      if (!UUID.test(request.params.priceId)) return sendProblem(request, response, 400, 'INVALID_REQUEST', 'Invalid request', 'priceId must be a UUID.');
      if (Object.hasOwn(request.body ?? {}, 'storeId') || Object.hasOwn(request.body ?? {}, 'store_id')) {
        return sendProblem(request, response, 403, 'TENANT_SCOPE_OVERRIDE_FORBIDDEN', 'Tenant scope override is forbidden', 'storeId cannot be overridden during publication.');
      }
      const result = await idempotency.execute({
        companyId: request.params.companyId, request, operation: `publish-price:${request.params.priceId}`,
        action: async () => ({
          status: 202,
          body: {
            publication: await pricePublicationService.publishPrice({
              companyId: request.params.companyId,
              priceId: request.params.priceId,
              actorUserId: request.auth.sub,
              correlationId: request.correlationId,
            }),
          },
        }),
      });
      response.status(result.status).json(result.body);
    } catch (error) { next(error); }
  });

  router.get('/companies/:companyId/price-publication-events', authorizeCompany, async (request, response, next) => {
    try {
      const { limit, offset } = parsePagination(request);
      const events = await pricePublicationService.listEvents({
        companyId: request.params.companyId,
        status: request.query.status ?? null,
        productId: request.query.productId ?? null,
        storeId: request.query.storeId ?? null,
        limit,
        offset,
      });
      response.json({ events, limit, offset });
    } catch (error) { next(error); }
  });

  router.post('/companies/:companyId/price-publication-events/:eventId/confirm', authorizeCompany, async (request, response, next) => {
    try {
      if (request.auth.role !== 'platform_admin') {
        return sendProblem(request, response, 403, 'AUTH_FORBIDDEN', 'Insufficient role');
      }
      if (!UUID.test(request.params.eventId)) return sendProblem(request, response, 400, 'INVALID_REQUEST', 'Invalid request', 'eventId must be a UUID.');
      const publication = await pricePublicationService.confirmEvent({
        companyId: request.params.companyId,
        eventId: request.params.eventId,
        actorUserId: request.auth.sub,
        verifiedAmount: request.body?.verifiedAmount ?? null,
        evidence: request.body?.evidence ?? null,
      });
      response.json({ publication });
    } catch (error) { next(error); }
  });

  router.use((error, request, response, next) => {
    if (!(error instanceof DomainError)) return next(error);
    return sendProblem(request, response, error.status, error.code, error.title, error.detail);
  });

  return router;
}

module.exports = { createPricesRouter };
