'use strict';

const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const { createProblemDetails } = require('@esl-v2/shared-contracts');
const { LifecycleError } = require('./lifecycle.service');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function problem(request, response, status, code, title, details) {
  const body = createProblemDetails({ status, code, title, instance: request.originalUrl, correlationId: request.correlationId });
  response.status(status).type('application/problem+json').json(details ? { ...body, details } : body);
}

// Reversible, audited deactivation of companies, stores, products and users (platform_admin only).
function createLifecycleRouter({ service, authenticate, authorizeAdmin }) {
  const router = Router();
  const mutations = rateLimit({ windowMs: 15 * 60 * 1000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false });
  for (const name of ['companyId', 'storeId', 'productId', 'userId']) {
    router.param(name, (request, response, next, value) => (UUID.test(value) ? next() : problem(request, response, 400, 'INVALID_REQUEST', 'Invalid resource ID')));
  }

  const handle = (fn) => async (request, response, next) => {
    try {
      await fn(request, response);
    } catch (error) {
      if (error instanceof LifecycleError) return problem(request, response, error.status, error.code, error.message, error.details);
      next(error);
    }
  };
  const statusRequest = (request) => {
    const { active, reason } = request.body ?? {};
    if (typeof active !== 'boolean') throw new LifecycleError(400, 'INVALID_REQUEST', 'active must be boolean');
    if (reason !== undefined && reason !== null && (typeof reason !== 'string' || reason.length > 500)) throw new LifecycleError(400, 'INVALID_REQUEST', 'reason must be text up to 500 characters');
    if (!active && (typeof reason !== 'string' || reason.trim().length < 3)) throw new LifecycleError(400, 'REASON_REQUIRED', 'A reason is required to deactivate');
    return {
      active, reason: typeof reason === 'string' && reason.trim() ? reason.trim() : null,
      actor: { id: request.auth.sub, role: request.auth.role },
      context: { ip: request.ip, userAgent: request.get('user-agent'), correlationId: request.correlationId },
    };
  };
  const guarded = [authenticate, authorizeAdmin];

  router.patch('/companies/:companyId/status', ...guarded, mutations, handle(async (request, response) => {
    response.json(await service.setCompanyStatus({ companyId: request.params.companyId, ...statusRequest(request) }));
  }));
  router.patch('/companies/:companyId/stores/:storeId/status', ...guarded, mutations, handle(async (request, response) => {
    response.json(await service.setStoreStatus({ companyId: request.params.companyId, storeId: request.params.storeId, ...statusRequest(request) }));
  }));
  router.patch('/companies/:companyId/products/:productId/status', ...guarded, mutations, handle(async (request, response) => {
    response.json(await service.setProductStatus({ companyId: request.params.companyId, productId: request.params.productId, ...statusRequest(request) }));
  }));
  router.patch('/users/:userId/status', ...guarded, mutations, handle(async (request, response) => {
    response.json(await service.setUserStatus({ userId: request.params.userId, ...statusRequest(request) }));
  }));
  router.get('/companies/:companyId/products', ...guarded, handle(async (request, response) => {
    const { search = '', status = 'all', storeId = '', offset = '0' } = request.query;
    if (typeof search !== 'string' || search.length > 100 || !['all', 'active', 'inactive'].includes(status)
      || typeof offset !== 'string' || !/^\d{1,7}$/.test(offset) || (storeId !== '' && (typeof storeId !== 'string' || !UUID.test(storeId)))) {
      throw new LifecycleError(400, 'INVALID_REQUEST', 'Invalid product filter');
    }
    response.json(await service.listProducts({ companyId: request.params.companyId, search: search.trim(), status, storeId: storeId || null, offset: Number(offset) }));
  }));
  router.get('/lifecycle/:entityType/:entityId/history', ...guarded, handle(async (request, response) => {
    const { entityType, entityId } = request.params;
    if (!['company', 'store', 'user', 'product', 'promotion'].includes(entityType) || !UUID.test(entityId)) throw new LifecycleError(400, 'INVALID_REQUEST', 'Invalid entity');
    response.json({ history: await service.history({ entityType, entityId }) });
  }));
  return router;
}

module.exports = { createLifecycleRouter };
