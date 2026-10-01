'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { createAuthService } = require('../src/auth/auth.service');

const jwtSecret = 'test-only-v2-secret-with-at-least-32-bytes';
const password = 'customer-test-password-2030';

async function createService(user) {
  const passwordHash = await bcrypt.hash(password, 4);
  const database = {
    async query(sql) {
      if (sql.includes('FROM app_users AS user_account')) {
        return { rows: user ? [{
          id: user.id,
          email: user.email,
          passwordHash,
          displayName: user.displayName,
          role: user.role,
          companyId: user.companyId,
          active: user.active,
          validFrom: new Date(Date.now() - 60_000),
          validUntil: null,
          companyName: user.role === 'customer' ? 'Demo company' : null,
          companyStatus: user.role === 'customer' ? 'active' : null,
        }] : [] };
      }
      if (sql.includes('UPDATE app_users SET last_login_at')) return { rowCount: 1, rows: [] };
      if (sql.includes('WHERE user_account.id = $1::uuid')) return { rows: [{
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        role: user.role,
        companyId: user.companyId,
        companyName: user.role === 'customer' ? 'Demo company' : null,
      }] };
      throw new Error(`Unexpected auth query: ${sql}`);
    },
  };

  return createAuthService({ database, jwtSecret, expiresIn: '8h' });
}

test('customer login issues a short-lived JWT scoped to the assigned company', async () => {
  const service = await createService({
    id: '11111111-1111-4111-8111-111111111111',
    email: 'customer@fast-price.local',
    displayName: 'Demo customer',
    role: 'customer',
    companyId: '10000000-0000-4000-8000-000000000001',
    active: true,
  });

  const result = await service.login('CUSTOMER@FAST-PRICE.LOCAL', password);
  const claims = jwt.verify(result.accessToken, jwtSecret, {
    algorithms: ['HS256'],
    issuer: 'fast-price-v2',
    audience: 'fast-price-v2',
  });

  assert.equal(result.user.role, 'customer');
  assert.equal(claims.companyId, '10000000-0000-4000-8000-000000000001');
  assert.equal(claims.role, 'customer');
  assert.equal(result.tokenType, 'Bearer');
});

test('invalid credentials do not reveal whether an account exists', async () => {
  const service = await createService(null);
  assert.equal(await service.login('missing@fast-price.local', password), null);
});

test('inactive or expired accounts cannot obtain a token', async () => {
  const inactiveService = await createService({
    id: '11111111-1111-4111-8111-111111111112',
    email: 'inactive@fast-price.local',
    displayName: 'Inactive customer',
    role: 'customer',
    companyId: '10000000-0000-4000-8000-000000000001',
    active: false,
  });

  assert.equal(await inactiveService.login('inactive@fast-price.local', password), null);
});