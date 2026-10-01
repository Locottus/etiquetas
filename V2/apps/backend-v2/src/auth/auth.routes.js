'use strict';

const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const { createProblemDetails } = require('@esl-v2/shared-contracts');

function createAuthRouter({ service, authenticate }) {
  const router = Router();
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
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