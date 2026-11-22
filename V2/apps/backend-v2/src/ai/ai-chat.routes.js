'use strict';

const { Router } = require('express');
const { randomUUID } = require('node:crypto');
const { rateLimit } = require('express-rate-limit');
const { createProblemDetails } = require('@esl-v2/shared-contracts');
const { AiError } = require('./errors');
const { validId } = require('./ai-admin.service');

function createAiChatRouter({ service, adminService, database, authenticate, authorize, mode }) {
  const router = Router({ mergeParams: true });
  const problem = (req, res, status, code) => res.status(status).type('application/problem+json').json(
    createProblemDetails({ status, code, title: code, correlationId: req.correlationId }));
  const handle = (action) => async (req, res, next) => {
    try { await action(req, res, next); }
    catch (error) { if (error instanceof AiError) return problem(req, res, error.status, error.code); return next(error); }
  };
  const limit = rateLimit({ windowMs: 60000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false,
    keyGenerator: (req) => `${req.auth.sub}:${req.aiCompanyId ?? 'platform'}`,
    handler: (req, res) => problem(req, res, 429, 'AI_RATE_LIMITED') });
  router.use(authenticate, authorize);
  router.use(handle(async (req, res, next) => {
    let companyId = null;
    if (mode === 'customer') {
      companyId = req.auth.companyId;
      if (!validId(companyId)) throw new AiError(403, 'TENANT_ACCESS_DENIED');
      if (req.query.companyId !== undefined || Object.hasOwn(req.body ?? {}, 'companyId')) throw new AiError(403, 'TENANT_SCOPE_OVERRIDE_FORBIDDEN');
    } else if (mode === 'support') {
      companyId = req.params.companyId;
      if (!validId(companyId)) throw new AiError(400, 'AI_INVALID_REQUEST');
      const active = await database.query("SELECT 1 FROM companies WHERE id = $1::uuid AND status = 'active'", [companyId]);
      if (!active.rowCount) throw new AiError(404, 'TENANT_ACCESS_DENIED');
      await database.query(`INSERT INTO platform_admin_customer_access_logs
        (id,actor_user_id,company_id,event_type,http_method,request_path,resource_type,request_details,correlation_id,ip_address,user_agent)
        VALUES ($1::uuid,$2::uuid,$3::uuid,'customer_workspace_viewed',$4,$5,'assistant','{}'::jsonb,$6,$7,$8)`,
      [randomUUID(), req.auth.sub, companyId, req.method, req.path, req.correlationId, req.ip ?? null, req.get('user-agent') ?? null]);
    }
    req.aiCompanyId = companyId;
    next();
  }));
  router.use(limit);
  const scope = (req) => ({ companyId: req.aiCompanyId, userId: req.auth.sub });
  router.get('/quota', handle(async (req, res) => res.json(mode === 'platform' ? await adminService.budget() : await adminService.entitlement(req.aiCompanyId))));
  router.get('/conversations', handle(async (req, res) => res.json(await service.listConversations(scope(req)))));
  router.post('/conversations', handle(async (req, res) => res.status(201).json(await service.createConversation(scope(req)))));
  router.get('/conversations/:conversationId', handle(async (req, res) => res.json(await service.conversation({ ...scope(req), conversationId: req.params.conversationId }))));
  router.patch('/conversations/:conversationId', handle(async (req, res) => res.json(await service.renameConversation({
    ...scope(req), conversationId: req.params.conversationId, title: req.body?.title,
  }))));
  router.delete('/conversations/:conversationId', handle(async (req, res) => {
    await service.deleteConversation({ ...scope(req), conversationId: req.params.conversationId });
    res.status(204).end();
  }));
  router.post('/conversations/:conversationId/messages', handle(async (req, res) => {
    const prepared = await service.prepare({ ...scope(req), conversationId: req.params.conversationId, input: req.body,
      idempotencyKey: req.get('idempotency-key'), correlationId: req.correlationId, mode });
    res.status(200).set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    const controller = new AbortController();
    res.on('close', () => { if (!res.writableEnded) controller.abort(); });
    const send = (payload) => { if (!res.destroyed) res.write(`data: ${JSON.stringify(payload)}\n\n`); };
    send({ type: 'accepted', requestId: prepared.reservation.id, correlationId: req.correlationId });
    try {
      const result = await service.generate(prepared, { signal: controller.signal, onDelta: (text) => send({ type: 'delta', text }) });
      send({ type: 'completed', ...result, correlationId: req.correlationId });
    } catch (error) {
      send({ type: 'error', code: error instanceof AiError ? error.code : 'AI_PROVIDER_ERROR', correlationId: req.correlationId,
        requestId: prepared.reservation.id,
        requestStatus: prepared.reservation.replayed ? prepared.reservation.status : 'unconfirmed',
        requiresReconciliation: !prepared.reservation.replayed || prepared.reservation.status === 'unknown' });
    } finally { if (!res.destroyed) res.end(); }
  }));
  return router;
}

module.exports = { createAiChatRouter };
