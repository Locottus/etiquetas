'use strict';

const express = require('express');
const { randomUUID } = require('node:crypto');
const { createProblemDetails } = require('@esl-v2/shared-contracts');
const helmet = require('helmet');
const { pool } = require('./db/pool');

function createApp({ database = pool } = {}) {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(express.json({ limit: '1mb' }));
  app.use((request, response, next) => {
    const suppliedId = request.get('x-correlation-id');
    const correlationId = suppliedId && /^[A-Za-z0-9._:-]{1,120}$/.test(suppliedId)
      ? suppliedId
      : randomUUID();

    request.correlationId = correlationId;
    response.set('x-correlation-id', correlationId);
    next();
  });

  app.get('/api/v2/health', (request, response) => {
    response.status(200).json({
      status: 'ok',
      service: 'backend-v2',
      correlationId: request.correlationId,
    });
  });

  app.get('/api/v2/ready', async (request, response) => {
    try {
      if (!database) throw new Error('Database is not configured.');
      await database.query('SELECT 1');
      response.status(200).json({
        status: 'ready',
        database: 'ok',
        correlationId: request.correlationId,
      });
    } catch {
      const problem = createProblemDetails({
        status: 503,
        code: 'DATABASE_UNAVAILABLE',
        title: 'Database unavailable',
        correlationId: request.correlationId,
      });

      response.status(problem.status).type('application/problem+json').json(problem);
    }
  });

  app.use((request, response) => {
    const problem = createProblemDetails({
      status: 404,
      code: 'RESOURCE_NOT_FOUND',
      title: 'Resource not found',
      instance: request.originalUrl,
      correlationId: request.correlationId,
    });

    response.status(problem.status).type('application/problem+json').json(problem);
  });

  app.use((error, request, response, next) => {
    if (response.headersSent) return next(error);

    const problem = createProblemDetails({
      status: error.status === 400 ? 400 : 500,
      code: error.status === 400 ? 'INVALID_REQUEST' : 'INTERNAL_ERROR',
      title: error.status === 400 ? 'Invalid request' : 'Internal server error',
      correlationId: request.correlationId,
    });

    response.status(problem.status).type('application/problem+json').json(problem);
  });

  return app;
}

const app = createApp();

module.exports = { app, createApp };