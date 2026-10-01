'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { createAuthenticationMiddleware, requireRoles } = require('../src/auth/auth.middleware');

const jwtSecret = 'test-only-v2-secret-with-at-least-32-bytes';
const userId = '11111111-1111-4111-8111-111111111111';
const companyId = '10000000-0000-4000-8000-000000000001';

function createToken(overrides = {}) {
  return jwt.sign({
    sub: userId,
    email: 'customer@fast-price.local',
    role: 'customer',
    companyId,
    ...overrides,
  }, jwtSecret, { algorithm: 'HS256', issuer: 'fast-price-v2', audience: 'fast-price-v2', expiresIn: '8h' });
}

async function runMiddleware(middleware, token) {
  let finish;
  const request = {
    auth: null,
    correlationId: 'request-test',
    get: () => token ? `Bearer ${token}` : '',
  };
  const response = {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    type() { return this; },
    json(body) { this.body = body; finish(); return this; },
  };

  await new Promise((resolve, reject) => {
    finish = resolve;
    const next = (error) => error ? reject(error) : resolve();
    Promise.resolve(middleware(request, response, next)).catch(reject);
  });
  return { request, response };
}

test('rejects missing tokens before role or tenant access', async () => {
  const middleware = createAuthenticationMiddleware({ jwtSecret, database: { query: async () => ({ rows: [] }) } });
  const { response } = await runMiddleware(middleware, null);

  assert.equal(response.statusCode, 401);
  assert.equal(response.body.code, 'AUTH_MISSING_TOKEN');
});

test('revokes a validly signed token when the user company no longer matches its claim', async () => {
  const middleware = createAuthenticationMiddleware({
    jwtSecret,
    database: { query: async () => ({ rows: [{ role: 'customer', companyId, companyStatus: 'active' }] }) },
  });
  const { response } = await runMiddleware(middleware, createToken({ companyId: '20000000-0000-4000-8000-000000000002' }));

  assert.equal(response.statusCode, 401);
  assert.equal(response.body.code, 'AUTH_SESSION_REVOKED');
});

test('only the requested role passes the authorization middleware', async () => {
  const request = { auth: { role: 'customer' } };
  const response = {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    type() { return this; },
    json(body) { this.body = body; return this; },
  };
  let passed = false;

  await requireRoles('platform_admin')(request, response, () => { passed = true; });

  assert.equal(passed, false);
  assert.equal(response.statusCode, 403);
  assert.equal(response.body.code, 'AUTH_FORBIDDEN');
});