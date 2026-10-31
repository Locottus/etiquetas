'use strict';

const { Router } = require('express');
const { rateLimit } = require('express-rate-limit');
const { createProblemDetails } = require('@esl-v2/shared-contracts');
const { EmailError } = require('./email.service');

function createEmailRouter({ service, authenticate, authorizeAdmin }) {
  const router = Router();
  router.use(authenticate, authorizeAdmin);
  const problem = (request, response, status, code) => response.status(status).type('application/problem+json').json(createProblemDetails({
    status, code, title: code, correlationId: request.correlationId,
  }));
  const handle = (execute) => async (request, response, next) => {
    try { await execute(request, response); }
    catch (error) { if (error instanceof EmailError) return problem(request, response, error.status, error.code); next(error); }
  };
  const limit = rateLimit({ windowMs: 60000, limit: 30, keyGenerator: (request) => request.auth.sub,
    standardHeaders: 'draft-8', legacyHeaders: false, handler: (request, response) => problem(request, response, 429, 'EMAIL_RATE_LIMITED') });
  router.param('emailId', (request, response, next, value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
    ? next() : problem(request, response, 400, 'EMAIL_INVALID_ID'));
  router.get('/health', (request, response) => response.json(service.health()));
  router.post(['/send-email', '/send-mail'], limit, handle(async (request, response) => {
    response.status(202).json(await service.enqueue({ input: request.body, requestedBy: request.auth.sub,
      idempotencyKey: request.get('idempotency-key'), correlationId: request.correlationId }));
  }));
  router.get('/:emailId', handle(async (request, response) => response.json(await service.status(request.params.emailId))));
  router.post('/:emailId/retry', limit, handle(async (request, response) => response.status(202).json(await service.retry(request.params.emailId))));
  return router;
}

module.exports = { createEmailRouter };