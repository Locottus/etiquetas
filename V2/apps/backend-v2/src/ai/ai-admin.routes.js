'use strict';

const { Router } = require('express');
const { rateLimit } = require('express-rate-limit');
const { createProblemDetails } = require('@esl-v2/shared-contracts');
const { AiError } = require('./errors');

function createAiAdminRouter({ service, authenticate, authorizeAdmin }) {
  const router = Router();
  const problem = (req, res, status, code) => res.status(status).type('application/problem+json').json(
    createProblemDetails({ status, code, title: code, correlationId: req.correlationId }));
  const handle = (action) => async (req, res, next) => {
    try { await action(req, res); }
    catch (error) { if (error instanceof AiError) return problem(req, res, error.status, error.code); return next(error); }
  };
  const limit = rateLimit({ windowMs: 60000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false,
    keyGenerator: (req) => req.auth.sub, handler: (req, res) => problem(req, res, 429, 'AI_RATE_LIMITED') });
  router.use(authenticate, authorizeAdmin, limit);
  router.get('/provider', handle(async (req, res) => res.json(await service.provider())));
  router.put('/provider', handle(async (req, res) => res.json(await service.saveProvider({ input: req.body, actorId: req.auth.sub, correlationId: req.correlationId }))));
  router.post('/provider/test', handle(async (req, res) => res.json(await service.testProvider({ actorId: req.auth.sub, correlationId: req.correlationId }))));
  router.get('/requests/uncertain', handle(async (req, res) => res.json(await service.uncertainRequests())));
  router.post('/requests/:requestId/reconcile', handle(async (req, res) => res.json(await service.reconcileRequest({
    requestId: req.params.requestId, actorId: req.auth.sub, correlationId: req.correlationId, input: req.body,
  }))));
  router.get('/budget', handle(async (req, res) => res.json(await service.budget())));
  router.put('/budget', handle(async (req, res) => res.json(await service.saveBudget({ input: req.body, actorId: req.auth.sub, correlationId: req.correlationId }))));
  router.get('/pricing/:model', handle(async (req, res) => res.json(await service.pricing(req.params.model))));
  router.put('/pricing/:model', handle(async (req, res) => res.json(await service.savePricing({ model: req.params.model, input: req.body, actorId: req.auth.sub, correlationId: req.correlationId }))));
  router.get('/companies', handle(async (req, res) => res.json(await service.companies({ search: req.query.search ?? '', offset: Number(req.query.offset ?? 0) }))));
  router.get('/companies/:companyId/entitlement', handle(async (req, res) => res.json(await service.entitlement(req.params.companyId))));
  router.put('/companies/:companyId/entitlement', handle(async (req, res) => res.json(await service.saveEntitlement({
    companyId: req.params.companyId, actorId: req.auth.sub, correlationId: req.correlationId, input: req.body,
  }))));
  router.get('/companies/:companyId/usage', handle(async (req, res) => res.json(await service.usage(req.params.companyId))));
  router.post('/companies/:companyId/topups', handle(async (req, res) => res.status(201).json(await service.topup({
    companyId: req.params.companyId, actorId: req.auth.sub, correlationId: req.correlationId,
    input: req.body, idempotencyKey: req.get('idempotency-key'),
  }))));
  return router;
}

module.exports = { createAiAdminRouter };
