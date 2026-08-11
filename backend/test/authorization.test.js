const test = require('node:test');
const assert = require('node:assert/strict');

const { requireAdmin } = require('../src/middlewares/authorization.middleware');
const { resolveDatabaseConfig } = require('../src/config/database');

test('requireAdmin rejects non-admin users', () => {
  let statusCode;
  let responseBody;
  let nextCalled = false;

  const req = { user: { es_administrador: false } };
  const res = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(body) {
      responseBody = body;
    }
  };
  const next = () => {
    nextCalled = true;
  };

  requireAdmin(req, res, next);

  assert.equal(statusCode, 403);
  assert.equal(responseBody.error.code, 'AUTH_FORBIDDEN');
  assert.equal(nextCalled, false);
});

test('resolveDatabaseConfig uses DATABASE_URL when provided', () => {
  process.env.DATABASE_URL = 'postgresql://app:secret@db.internal:5432/esl_prod';
  process.env.DB_HOST = '';
  process.env.DB_PORT = '';
  process.env.DB_NAME = '';
  process.env.DB_USER = '';
  process.env.DB_PASSWORD = '';

  const config = resolveDatabaseConfig();

  assert.equal(config.connectionString, 'postgresql://app:secret@db.internal:5432/esl_prod');
  assert.equal(config.ssl, false);
});
