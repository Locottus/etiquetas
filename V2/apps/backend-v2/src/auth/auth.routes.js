'use strict';

const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const { randomUUID } = require('node:crypto');
const { createProblemDetails } = require('@esl-v2/shared-contracts');

function createAuthRouter({ service, authenticate, notifications = null, logger = console }) {
  const router = Router();
  const recentRateLimitAlerts = new Map();
  const reportRateLimit = (request, type) => {
    const now = Date.now();
    for (const [eventType, expiresAt] of recentRateLimitAlerts) {
      if (expiresAt <= now) recentRateLimitAlerts.delete(eventType);
    }
    if (recentRateLimitAlerts.has(type)) return;
    recentRateLimitAlerts.set(type, now + 15 * 60 * 1000);
    if (typeof notifications?.publishOperational !== 'function') return;
    Promise.resolve().then(() => notifications.publishOperational({
      type,
      eventId: randomUUID(),
      correlationId: request.correlationId,
    })).catch((error) => logger.error('Authentication rate-limit notification failed', { code: error.code ?? error.name }));
  };
  const rateLimitHandler = (type) => (request, response, _next, options) => {
    reportRateLimit(request, type);
    const problem = createProblemDetails({
      status: options.statusCode,
      code: 'AUTH_RATE_LIMITED',
      title: 'Too many requests',
      correlationId: request.correlationId,
    });
    response.status(options.statusCode).type('application/problem+json').json(problem);
  };
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: rateLimitHandler('auth.login_rate_limited'),
  });
  const recoveryLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: rateLimitHandler('auth.recovery_rate_limited'),
  });

  router.post('/login', loginLimiter, async (request, response, next) => {
    const { email, password } = request.body ?? {};
    if (
      typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      typeof password !== 'string' || password.length < 12 || password.length > 256
    ) {
      const problem = createProblemDetails({
        status: 400,
        code: 'INVALID_LOGIN_REQUEST',
        title: 'Invalid login request',
        correlationId: request.correlationId,
      });

      return response.status(400).type('application/problem+json').json(problem);
    }

    try {
      const result = await service.login(email, password);
      if (!result) {
        const problem = createProblemDetails({
          status: 401,
          code: 'AUTH_INVALID_CREDENTIALS',
          title: 'Invalid email or password',
          correlationId: request.correlationId,
        });
        return response.status(401).type('application/problem+json').json(problem);
      }

      response.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/password/forgot', recoveryLimiter, async (request, response, next) => {
    const { email } = request.body ?? {};
    if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      const problem = createProblemDetails({ status: 400, code: 'INVALID_RECOVERY_REQUEST', title: 'Invalid recovery request', correlationId: request.correlationId });
      return response.status(400).type('application/problem+json').json(problem);
    }
    try {
      await service.requestPasswordReset(email, request.correlationId);
      response.status(202).json({ accepted: true });
    } catch (error) { next(error); }
  });

  router.post('/password/reset', recoveryLimiter, async (request, response, next) => {
    const { token, newPassword } = request.body ?? {};
    if (typeof token !== 'string' || typeof newPassword !== 'string' ||
      newPassword.length < 12 ||
      Buffer.byteLength(newPassword, 'utf8') > 72) {
      const problem = createProblemDetails({ status: 400, code: 'INVALID_RESET_REQUEST', title: 'Invalid reset request', correlationId: request.correlationId });
      return response.status(400).type('application/problem+json').json(problem);
    }
    try {
      const reset = await service.resetPassword(token, newPassword);
      if (!reset) {
        const problem = createProblemDetails({ status: 400, code: 'RESET_TOKEN_INVALID', title: 'The reset link is invalid or expired', correlationId: request.correlationId });
        return response.status(400).type('application/problem+json').json(problem);
      }
      response.status(204).end();
    } catch (error) { next(error); }
  });

  router.get('/me', authenticate, async (request, response, next) => {
    try {
      const user = await service.getProfile(request.auth.sub);
      if (!user) {
        const problem = createProblemDetails({
          status: 401,
          code: 'AUTH_USER_INACTIVE',
          title: 'Account is no longer active',
          correlationId: request.correlationId,
        });
        return response.status(401).type('application/problem+json').json(problem);
      }

      response.json({ user });
    } catch (error) {
      next(error);
    }
  });

  return router;
}

module.exports = { createAuthRouter };