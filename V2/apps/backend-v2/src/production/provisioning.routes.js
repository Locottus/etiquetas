'use strict';

const { randomUUID } = require('node:crypto');
const { Router, raw } = require('express');
const { createProblemDetails } = require('@esl-v2/shared-contracts');
const { buildTemplate } = require('./spreadsheet-import');
const { ProvisioningError } = require('./provisioning.service');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EXTERNAL_ID = /^[A-Za-z0-9._:-]{1,80}$/;

function problem(request, response, status, code, title, detail) {
  const body = createProblemDetails({ status, code, title, detail, instance: request.originalUrl, correlationId: request.correlationId });
  response.status(status).type('application/problem+json').json(body);
}

const isText = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;

// Platform-admin onboarding API for real provider connections. Responses never include secrets.
function createProvisioningRouter({ service, reconciliation, productSync, database, authenticate, authorizeAdmin, priceService = null, pricingIdempotency = null }) {
  const router = Router();
  router.use(authenticate, authorizeAdmin);
  router.use((request, response, next) => {
    if (request.query.connectionId !== undefined && (typeof request.query.connectionId !== 'string' || !UUID.test(request.query.connectionId))) return problem(request, response, 400, 'INVALID_REQUEST', 'Invalid connectionId');
    next();
  });
  for (const name of ['companyId', 'connectionId']) {
    router.param(name, (request, response, next, value) => (UUID.test(value) ? next() : problem(request, response, 400, 'INVALID_REQUEST', 'Invalid resource ID')));
  }

  const actor = (request) => ({ id: request.auth.sub, role: request.auth.role });
  const handle = (fn) => async (request, response, next) => {
    try {
      await fn(request, response);
    } catch (error) {
      if (error instanceof ProvisioningError || (error.status >= 400 && error.status < 500 && error.code)) return problem(request, response, error.status, error.code, error.message);
      if (typeof error?.code === 'string' && error.code.startsWith('ZKONG_')) {
        return problem(request, response, 502, error.code, 'Provider request failed', error.message);
      }
      next(error);
    }
  };

  router.get('/adapters', handle(async (request, response) => {
    response.json({ adapters: service.listAdapters() });
  }));
  router.get('/connection-providers', handle(async (request, response) => {
    response.json({ providers: await service.connectionProviders() });
  }));
  const statusFilter = (request) => (request.query.status === 'all' ? 'all' : 'active');
  router.get('/companies/:companyId/stores', handle(async (request, response) => {
    response.json({ stores: (await database.query(`SELECT id, code, name, status FROM stores WHERE company_id = $1::uuid
      AND ($2 = 'all' OR status = 'active') ORDER BY name`, [request.params.companyId, statusFilter(request)])).rows });
  }));
  router.post('/companies/:companyId/stores', handle(async (request, response) => {
    const { code, name } = request.body ?? {};
    if (!isText(code, 80) || !isText(name, 180)) return problem(request, response, 400, 'INVALID_REQUEST', 'Store code and name are required');
    const store = (await database.query(`INSERT INTO stores (id, company_id, code, name)
      SELECT $1::uuid, id, $3, $4 FROM companies WHERE id = $2::uuid AND status = 'active'
      ON CONFLICT (company_id, code) DO NOTHING RETURNING id, code, name`, [randomUUID(), request.params.companyId, code.trim(), name.trim()])).rows[0];
    if (!store) return problem(request, response, 409, 'STORE_CREATION_CONFLICT', 'Store already exists or company is inactive');
    response.status(201).json(store);
  }));

  if (productSync) {
    router.get('/companies/:companyId/product-sync', handle(async (request, response) => {
      const { storeId, details } = request.query;
      if (storeId !== undefined && (typeof storeId !== 'string' || !UUID.test(storeId))) return problem(request, response, 400, 'INVALID_REQUEST', 'Invalid storeId');
      response.json(await productSync.status({ companyId: request.params.companyId, storeId: storeId ?? null, details: details !== 'false' }));
    }));
    router.post('/companies/:companyId/product-sync', handle(async (request, response) => {
      response.status(202).json(await productSync.enqueue({ companyId: request.params.companyId, correlationId: request.correlationId, actor: actor(request) }));
    }));
    router.post('/companies/:companyId/product-sync/retry', handle(async (request, response) => {
      response.status(202).json(await productSync.retry({ companyId: request.params.companyId }));
    }));
    router.post('/companies/:companyId/import-file/products', raw({ type: 'application/octet-stream', limit: '10mb' }), handle(async (request, response) => {
      const storeId = request.query.storeId;
      if (typeof storeId !== 'string' || !UUID.test(storeId) || !Buffer.isBuffer(request.body)) return problem(request, response, 400, 'INVALID_REQUEST', 'A store and a spreadsheet are required');
      response.json(await productSync.importProductsFile({ companyId: request.params.companyId, storeId, buffer: request.body,
        commit: request.query.commit === 'true', sync: request.query.sync !== 'false', correlationId: request.correlationId, actor: actor(request) }));
    }));
  }

  router.post('/providers', handle(async (request, response) => {
    const { code, displayName, adapterKey } = request.body ?? {};
    if (typeof code !== 'string' || !/^[a-z][a-z0-9_-]{1,59}$/.test(code) || !isText(displayName, 140) || !isText(adapterKey, 60)) {
      return problem(request, response, 400, 'INVALID_REQUEST', 'Invalid provider request', 'Use a valid code, displayName and installed adapterKey.');
    }
    response.status(201).json(await service.registerProvider({ code, displayName: displayName.trim(), adapterKey, actor: actor(request) }));
  }));

  router.post('/companies', handle(async (request, response) => {
    const { code, name } = request.body ?? {};
    if (!isText(code, 80) || !/^[A-Za-z0-9._-]+$/.test(code) || !isText(name, 180)) {
      return problem(request, response, 400, 'INVALID_REQUEST', 'code and name are required');
    }
    const result = await database.query(
      "INSERT INTO companies (id, code, name) VALUES ($1::uuid, $2, $3) ON CONFLICT (code) DO NOTHING RETURNING id::text, code, name",
      [randomUUID(), code, name.trim()]
    );
    if (!result.rows[0]) return problem(request, response, 409, 'COMPANY_CODE_TAKEN', 'Company code already exists');
    response.status(201).json(result.rows[0]);
  }));

  router.get('/companies', handle(async (request, response) => {
    const result = await database.query(`
      SELECT id::text AS id, code, name, status
      FROM companies
      WHERE $1 = 'all' OR status = 'active'
      ORDER BY name
      LIMIT 1000
    `, [statusFilter(request)]);
    response.json({ companies: result.rows });
  }));

  router.post('/companies/:companyId/connections', handle(async (request, response) => {
    const { providerCode, name, config, password, secret } = request.body ?? {};
    if (!isText(providerCode, 60) || !isText(name, 180) || !config || typeof config !== 'object' || (!secret && !isText(password, 500))) {
      return problem(request, response, 400, 'INVALID_REQUEST', 'Invalid connection request');
    }
    const result = await service.createConnection({
      companyId: request.params.companyId, providerCode, name: name.trim(), config, password, secret,
      actor: actor(request), correlationId: request.correlationId,
    });
    response.status(201).json(result);
  }));

  router.get('/companies/:companyId/connections', handle(async (request, response) => {
    response.json({ connections: await service.listConnections({ companyId: request.params.companyId }) });
  }));
  router.patch('/companies/:companyId/connections/:connectionId', handle(async (request, response) => {
    if (typeof request.body?.enabled !== 'boolean') return problem(request, response, 400, 'INVALID_REQUEST', 'enabled must be boolean');
    response.json(await service.setConnectionState({ companyId: request.params.companyId, connectionId: request.params.connectionId,
      enabled: request.body.enabled, actor: actor(request), correlationId: request.correlationId }));
  }));

  router.put('/companies/:companyId/connections/:connectionId/credentials', handle(async (request, response) => {
    if (request.body?.config) {
      return response.json(await service.updateConfiguration({ companyId: request.params.companyId, connectionId: request.params.connectionId,
        config: request.body.config, secret: request.body.secret, actor: actor(request), correlationId: request.correlationId }));
    }
    const { account, baseUrl, password } = request.body ?? {};
    const invalid = (account !== undefined && !isText(account, 200))
      || (password !== undefined && password !== '' && !isText(password, 500))
      || (baseUrl !== undefined && typeof baseUrl !== 'string');
    if (invalid || (account === undefined && baseUrl === undefined && !password)) {
      return problem(request, response, 400, 'INVALID_REQUEST', 'Invalid credentials request');
    }
    response.json(await service.updateCredentials({
      companyId: request.params.companyId, connectionId: request.params.connectionId,
      account, baseUrl, password: password || undefined, actor: actor(request), correlationId: request.correlationId,
    }));
  }));

  router.put('/companies/:companyId/connections/:connectionId/secret', handle(async (request, response) => {
    if (!isText(request.body?.password, 500)) return problem(request, response, 400, 'INVALID_REQUEST', 'password is required');
    response.json(await service.rotateSecret({
      companyId: request.params.companyId, connectionId: request.params.connectionId,
      password: request.body.password, actor: actor(request), correlationId: request.correlationId,
    }));
  }));

  router.post('/companies/:companyId/connections/:connectionId/test', handle(async (request, response) => {
    response.json(await service.testConnection({ companyId: request.params.companyId, connectionId: request.params.connectionId }));
  }));

  router.get('/companies/:companyId/connections/:connectionId/external-stores', handle(async (request, response) => {
    response.json({ stores: await service.discoverStores({ companyId: request.params.companyId, connectionId: request.params.connectionId }) });
  }));

  router.post('/companies/:companyId/connections/:connectionId/stores', handle(async (request, response) => {
    const { externalStoreId, name, storeId } = request.body ?? {};
    if (!isText(externalStoreId, 180) || (storeId !== undefined && !UUID.test(storeId)) || (name !== undefined && !isText(name, 180))) {
      return problem(request, response, 400, 'INVALID_REQUEST', 'Invalid store mapping request');
    }
    response.status(201).json(await service.mapStore({
      companyId: request.params.companyId, connectionId: request.params.connectionId, externalStoreId, storeId, name,
      actor: actor(request), correlationId: request.correlationId,
    }));
  }));

  router.post('/companies/:companyId/connections/:connectionId/import', handle(async (request, response) => {
    const { storeId, maxPages } = request.body ?? {};
    if (typeof storeId !== 'string' || !UUID.test(storeId) ||
        (maxPages !== undefined && (!Number.isInteger(maxPages) || maxPages < 1 || maxPages > 200))) {
      return problem(request, response, 400, 'INVALID_REQUEST', 'Invalid import request');
    }
    response.json(await service.importStore({
      companyId: request.params.companyId, connectionId: request.params.connectionId, storeId, maxPages,
      actor: actor(request), correlationId: request.correlationId,
    }));
  }));

  router.get('/import-template', handle(async (request, response) => {
    const kind = request.query.kind === 'labels' ? 'labels' : request.query.kind === 'products' ? 'products' : null;
    if (!kind) return problem(request, response, 400, 'INVALID_REQUEST', 'kind must be products or labels');
    response.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .set('Content-Disposition', `attachment; filename="plantilla-${kind}.xlsx"`)
      .send(buildTemplate(kind));
  }));

  // The file is sent as the raw request body (no multipart); query: storeId, commit, sync.
  const fileBody = raw({ type: () => true, limit: '10mb' });
  const fileImport = (kind) => handle(async (request, response) => {
    const { storeId } = request.query;
    if (typeof storeId !== 'string' || !UUID.test(storeId)) return problem(request, response, 400, 'INVALID_REQUEST', 'Invalid storeId');
    if (!Buffer.isBuffer(request.body) || request.body.length === 0) return problem(request, response, 400, 'IMPORT_FILE_EMPTY', 'The uploaded file is empty.');
    const args = {
      companyId: request.params.companyId, connectionId: request.params.connectionId, storeId, buffer: request.body,
      commit: request.query.commit === 'true', actor: actor(request), correlationId: request.correlationId,
    };
    response.json(kind === 'products'
      ? await service.importProductsFile({ ...args, sync: request.query.sync !== 'false' })
      : await service.importLabelsFile(args));
  });
  router.post('/companies/:companyId/connections/:connectionId/import-file/products', fileBody, fileImport('products'));
  router.post('/companies/:companyId/connections/:connectionId/import-file/labels', fileBody, fileImport('labels'));

  router.get('/companies/:companyId/access-points', handle(async (request, response) => {
    const { storeId } = request.query;
    if (storeId !== undefined && (typeof storeId !== 'string' || !UUID.test(storeId))) {
      return problem(request, response, 400, 'INVALID_REQUEST', 'Invalid storeId');
    }
    response.json({ accessPoints: await service.listAccessPoints({ companyId: request.params.companyId, storeId, connectionId: request.query.connectionId }) });
  }));

  router.post('/companies/:companyId/connections/:connectionId/access-points/sync', handle(async (request, response) => {
    const { storeId } = request.body ?? {};
    if (typeof storeId !== 'string' || !UUID.test(storeId)) return problem(request, response, 400, 'INVALID_REQUEST', 'Invalid sync request');
    response.json(await service.syncAccessPoints({
      companyId: request.params.companyId, connectionId: request.params.connectionId, storeId,
      actor: actor(request), correlationId: request.correlationId,
    }));
  }));

  router.get('/companies/:companyId/templates', handle(async (request, response) => {
    const { storeId } = request.query;
    if (storeId !== undefined && (typeof storeId !== 'string' || !UUID.test(storeId))) {
      return problem(request, response, 400, 'INVALID_REQUEST', 'Invalid storeId');
    }
    response.json({ templates: await service.listTemplates({ companyId: request.params.companyId, storeId, connectionId: request.query.connectionId }) });
  }));

  router.post('/companies/:companyId/connections/:connectionId/templates/sync', handle(async (request, response) => {
    const { storeId } = request.body ?? {};
    if (typeof storeId !== 'string' || !UUID.test(storeId)) return problem(request, response, 400, 'INVALID_REQUEST', 'Invalid sync request');
    response.json(await service.syncTemplates({
      companyId: request.params.companyId, connectionId: request.params.connectionId, storeId,
      actor: actor(request), correlationId: request.correlationId,
    }));
  }));

  router.get('/companies/:companyId/media', handle(async (request, response) => {
    const { storeId } = request.query;
    if (storeId !== undefined && (typeof storeId !== 'string' || !UUID.test(storeId))) {
      return problem(request, response, 400, 'INVALID_REQUEST', 'Invalid storeId');
    }
    response.json({ media: await service.listMedia({ companyId: request.params.companyId, storeId, connectionId: request.query.connectionId }) });
  }));

  router.post('/companies/:companyId/connections/:connectionId/media/product-image', handle(async (request, response) => {
    const { storeId, barCode, picNum, contentType, dataBase64 } = request.body ?? {};
    if (typeof storeId !== 'string' || !UUID.test(storeId) || typeof barCode !== 'string' || !EXTERNAL_ID.test(barCode) ||
        (picNum !== undefined && (!Number.isInteger(picNum) || picNum < 1 || picNum > 10)) ||
        typeof contentType !== 'string' || typeof dataBase64 !== 'string') {
      return problem(request, response, 400, 'INVALID_REQUEST', 'Invalid media upload request');
    }
    response.status(201).json(await service.uploadProductImage({
      companyId: request.params.companyId, connectionId: request.params.connectionId, storeId, barCode, picNum: picNum ?? 1,
      contentType, dataBase64, actor: actor(request), correlationId: request.correlationId,
    }));
  }));

  router.put('/companies/:companyId/products/:productId/price', handle(async (request, response) => {
    const { price } = request.body ?? {};
    if (!UUID.test(request.params.productId)) return problem(request, response, 400, 'INVALID_REQUEST', 'Invalid product ID');
    const apply = async () => priceService
      ? priceService.setProductPrice({
          companyId: request.params.companyId, productId: request.params.productId,
          price, actorUserId: request.auth.sub, correlationId: request.correlationId,
        })
      : service.updateProductPrice({
          companyId: request.params.companyId, productId: request.params.productId, price,
          actor: actor(request), correlationId: request.correlationId,
        });
    const result = pricingIdempotency
      ? await pricingIdempotency.execute({
          companyId: request.params.companyId, request,
          operation: `admin-product-price:${request.params.productId}`,
          action: async () => ({ status: 200, body: await apply() }),
        })
      : { status: 200, body: await apply() };
    response.status(result.status).json(result.body);
  }));

  router.post('/companies/:companyId/reconcile', handle(async (request, response) => {
    if (!reconciliation) return problem(request, response, 501, 'NOT_IMPLEMENTED', 'Reconciliation is not configured');
    response.json(await reconciliation.reconcile({ companyId: request.params.companyId }));
  }));

  return router;
}

module.exports = { createProvisioningRouter };
