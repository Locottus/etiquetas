'use strict';

const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const { createProblemDetails } = require('@esl-v2/shared-contracts');
const { UserError } = require('./users.service');

function handle(action) {
  return async (request, response, next) => {
    try {
      await action(request, response);
    } catch (error) {
      if (!(error instanceof UserError)) return next(error);
      const problem = createProblemDetails({
        status: error.status, code: error.code, title: error.message,
        correlationId: request.correlationId,
      });
      response.status(error.status).type('application/problem+json').json(problem);
    }
  };
}

function createUserRouters({ service, authenticate, authorizeAdmin }) {
  const admin = Router();
  admin.use(authenticate, authorizeAdmin);
  admin.get('/companies', handle(async (request, response) => response.json(await service.listCompanies())));
  admin.get('/', handle(async (request, response) => {
    const offset = request.query.offset ?? '0';
    if (typeof offset !== 'string' || !/^\d{1,7}$/.test(offset)) {
      throw new UserError(400, 'INVALID_PAGE', 'Invalid pagination offset.');
    }
    response.json(await service.listUsers(Number(offset)));
  }));
  const mutations = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false });
  admin.post('/', mutations, handle(async (request, response) => {
    const result = await service.createUser(request.body);
    response.status(201).location(`/api/v2/admin/users/${result.user.id}`).json(result);
  }));
  admin.patch('/:userId/password', mutations, handle(async (request, response) => {
    await service.updatePassword(request.params.userId, request.body?.newPassword);
    response.status(204).end();
  }));

  const account = Router();
  account.patch('/', authenticate, mutations, handle(async (request, response) => {
    await service.updatePassword(request.auth.sub, request.body?.newPassword, request.body?.currentPassword, true);
    response.status(204).end();
  }));
  return { admin, account };
}

module.exports = { createUserRouters };
