'use strict';

const { Router, raw } = require('express');
const { rateLimit } = require('express-rate-limit');
const { createProblemDetails } = require('@esl-v2/shared-contracts');
const uuid = (value) => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

function createAsyncImportRouter({ service, authenticate, authorizeAdmin, notifications = null, logger = console }) {
  const router = Router({ mergeParams: true });
  const problem = (request, response, status, code) => response.status(status).type('application/problem+json').json(createProblemDetails({ status, code, title: code, correlationId: request.correlationId }));
  router.use(authenticate, authorizeAdmin, (request, response, next) => uuid(request.params.companyId) ? next() : problem(request, response, 400, 'INVALID_COMPANY_ID'));
  const handle = (action) => async (request, response, next) => {
    try { await action(request, response); }
    catch (error) { if (error.status >= 400 && error.status < 500) return problem(request, response, error.status, error.code); next(error); }
  };
  router.param('id', (request, response, next, value) => uuid(value) ? next() : problem(request, response, 400, 'INVALID_IMPORT_ID'));
  const limit = rateLimit({ windowMs: 60000, limit: 30, keyGenerator: (request) => request.auth.sub, standardHeaders: 'draft-8', legacyHeaders: false });
  router.post('/products', limit, raw({ type: 'application/octet-stream', limit: '10mb' }), handle(async (request, response) => {
    const { storeId, commit = 'false', sync = 'true' } = request.query;
    if (!uuid(storeId) || !['true', 'false'].includes(commit) || !['true', 'false'].includes(sync)) return problem(request, response, 400, 'INVALID_REQUEST');
    let filename;
    try { filename = decodeURIComponent(request.get('x-file-name') ?? ''); } catch { return problem(request, response, 400, 'IMPORT_FILENAME_INVALID'); }
    const job = await service.enqueue({ companyId: request.params.companyId, storeId, buffer: request.body, filename,
      commit: commit === 'true', sync: sync === 'true', requestedBy: request.auth.sub, idempotencyKey: request.get('idempotency-key'), correlationId: request.correlationId });
    if (notifications) {
      try {
        await notifications.notify({
          type: 'provisioning.started', companyId: request.params.companyId, requestedBy: request.auth.sub,
          eventId: job.id, correlationId: request.correlationId,
          data: { operationId: job.id, operationStatus: 'queued' },
        });
      } catch (error) {
        logger.error('Provisioning start notification could not be queued', { jobId: job.id, code: error.code ?? error.name });
      }
    }
    response.status(202).set('Location', `/api/v2/admin/companies/${request.params.companyId}/imports/${job.id}`).json(job);
  }));
  router.get('/', handle(async (request, response) => {
    if (!uuid(request.query.storeId)) return problem(request, response, 400, 'INVALID_STORE_ID');
    response.json({ jobs: await service.list(request.params.companyId, request.query.storeId) });
  }));
  router.get('/:id', handle(async (request, response) => response.json(await service.get(request.params.companyId, request.params.id))));
  router.post('/:id/commit', limit, handle(async (request, response) => {
    if (typeof request.body?.sync !== 'boolean') return problem(request, response, 400, 'INVALID_REQUEST');
    response.status(202).json(await service.commitPreview({ companyId: request.params.companyId, id: request.params.id, requestedBy: request.auth.sub,
      idempotencyKey: request.get('idempotency-key'), sync: request.body.sync, correlationId: request.correlationId }));
  }));
  router.post('/:id/cancel', limit, handle(async (request, response) => response.json(await service.cancel(request.params.companyId, request.params.id))));
  router.post('/:id/retry', limit, handle(async (request, response) => response.status(202).json(await service.retry(request.params.companyId, request.params.id))));
  return router;
}

module.exports = { createAsyncImportRouter };