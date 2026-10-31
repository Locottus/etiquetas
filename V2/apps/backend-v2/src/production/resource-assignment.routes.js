'use strict';

const { Router } = require('express');
const { rateLimit } = require('express-rate-limit');
const { createProblemDetails } = require('@esl-v2/shared-contracts');
const uuid = (value) => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

function createResourceAssignmentRouter({ service, authenticate, authorizeAdmin }) {
  const router = Router({ mergeParams: true });
  const problem = (request, response, status, code) => response.status(status).type('application/problem+json').json(createProblemDetails({ status, code, title: code, correlationId: request.correlationId }));
  router.use(authenticate, authorizeAdmin, (request, response, next) => uuid(request.params.companyId) ? next() : problem(request, response, 400, 'INVALID_COMPANY_ID'));
  const handle = (action) => async (request, response, next) => {
    try { await action(request, response); }
    catch (error) { if (error.status >= 400 && error.status < 500) return problem(request, response, error.status, error.code); next(error); }
  };
  router.get('/targets', handle(async (request, response) => {
    const { connectionId, storeId, search = '' } = request.query;
    if (!uuid(connectionId) || !uuid(storeId) || typeof search !== 'string' || search.length > 100) return problem(request, response, 400, 'INVALID_REQUEST');
    response.json({ labels: await service.targets({ companyId: request.params.companyId, connectionId, storeId, search }) });
  }));
  router.get('/', handle(async (request, response) => {
    const ids = typeof request.query.ids === 'string' ? request.query.ids.split(',') : null;
    const { connectionId, storeId } = request.query;
    if (ids ? !ids.length || ids.length > 20 || ids.some((id) => !uuid(id)) : !uuid(connectionId) || !uuid(storeId)) return problem(request, response, 400, 'INVALID_REQUEST');
    response.json({ operations: await service.status({ companyId: request.params.companyId, ids, connectionId: ids ? null : connectionId, storeId: ids ? null : storeId }) });
  }));
  router.post('/', rateLimit({ windowMs: 60000, limit: 30, keyGenerator: (request) => request.auth.sub, standardHeaders: 'draft-8', legacyHeaders: false }), handle(async (request, response) => {
    const body = request.body ?? {};
    const { labelIds, resourceId, kind, idempotencyKey } = body;
    if (Object.keys(body).some((key) => !['labelIds', 'resourceId', 'kind', 'idempotencyKey'].includes(key))) return problem(request, response, 400, 'ROUTING_OVERRIDE_FORBIDDEN');
    if (!Array.isArray(labelIds) || !labelIds.length || labelIds.length > 20 || new Set(labelIds).size !== labelIds.length || labelIds.some((id) => !uuid(id))
      || !uuid(resourceId) || !['template', 'accessPoint'].includes(kind) || typeof idempotencyKey !== 'string' || !/^[A-Za-z0-9._:-]{8,120}$/.test(idempotencyKey)) return problem(request, response, 400, 'INVALID_REQUEST');
    const results = [];
    for (const labelId of labelIds) {
      try { results.push(await service.enqueue({ companyId: request.params.companyId, labelId, kind, resourceId, idempotencyKey,
        actor: { id: request.auth.sub }, correlationId: request.correlationId })); }
      catch (error) {
        if (!(error.status >= 400 && error.status < 500)) throw error;
        results.push({ labelId, status: 'rejected', code: error.code });
      }
    }
    response.status(202).json({ results });
  }));
  router.post('/:id/reconcile', handle(async (request, response) => {
    if (!uuid(request.params.id)) return problem(request, response, 400, 'INVALID_OPERATION_ID');
    response.json(await service.reconcile({ companyId: request.params.companyId, id: request.params.id }));
  }));
  return router;
}

module.exports = { createResourceAssignmentRouter };