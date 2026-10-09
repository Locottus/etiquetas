'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { createUserService } = require('../src/users/users.service');
const { createApp } = require('../src/app');

const id = '11111111-1111-4111-8111-111111111111';
const companyId = '22222222-2222-4222-8222-222222222222';
const secret = 'test-secret-that-is-longer-than-32-bytes';
const password = 'initial-user-password';
const newPassword = 'new-user-password-123';

test('user creation normalizes email, hashes password and never returns hash', async () => {
  let values;
  const service = createUserService({
    query: async (sql, parameters) => {
      values = parameters;
      return { rows: [{ id, email: parameters[1], displayName: parameters[3], role: parameters[4], companyId: parameters[5], active: true }] };
    },
  });
  const result = await service.createUser({ email: ' ADMIN@Example.com ', displayName: ' Admin ', role: 'platform_admin', password });
  assert.equal(result.user.email, 'admin@example.com');
  assert.equal(result.user.displayName, 'Admin');
  assert.equal(await bcrypt.compare(password, values[2]), true);
  assert.equal(result.user.password_hash, undefined);
  assert.equal(values[5], null);
});

test('creation rejects duplicate emails, bad roles, missing company and bcrypt truncation', async () => {
  const service = createUserService({ query: async () => { throw Object.assign(new Error('duplicate'), { code: '23505' }); } });
  const input = { email: 'admin@example.com', displayName: 'Admin', role: 'platform_admin', password };
  await assert.rejects(service.createUser(input), { status: 409, code: 'USER_EMAIL_EXISTS' });
  await assert.rejects(service.createUser({ ...input, role: 'super_admin' }), { status: 400 });
  await assert.rejects(service.createUser({ ...input, role: 'customer' }), { code: 'INVALID_COMPANY' });
  await assert.rejects(service.createUser({ ...input, companyId }), { code: 'INVALID_COMPANY' });
  await assert.rejects(service.createUser({ ...input, password: 'a'.repeat(73) }), { code: 'INVALID_PASSWORD' });
  await assert.rejects(service.createUser({ ...input, password: 'é'.repeat(37) }), { code: 'INVALID_PASSWORD' });
});

test('customers require an existing active company, including at insertion time', async () => {
  const service = createUserService({ query: async () => ({ rows: [] }) });
  await assert.rejects(service.createUser({
    email: 'customer@example.com', displayName: 'Customer', role: 'customer', companyId, password,
  }), { code: 'INVALID_COMPANY' });
});

test('password updates verify current hash and use conditional atomic replacement', async () => {
  const originalHash = await bcrypt.hash(password, 4);
  let update;
  const service = createUserService({
    query: async (sql, parameters) => {
      if (sql.startsWith('SELECT')) return { rows: [{ password_hash: originalHash }] };
      assert.match(sql, /token_version = token_version \+ 1/);
      update = parameters;
      return { rows: [{ id }] };
    },
  });
  await assert.rejects(service.updatePassword(id, newPassword, 'wrong-password', true), { code: 'CURRENT_PASSWORD_INCORRECT' });
  assert.equal(update, undefined);
  await service.updatePassword(id, newPassword, password, true);
  assert.equal(update[2], originalHash);
  assert.equal(await bcrypt.compare(newPassword, update[1]), true);
});

test('password updates reject invalid IDs, missing users and concurrent changes', async () => {
  const hash = await bcrypt.hash(password, 4);
  const service = createUserService({ query: async (sql) => ({ rows: sql.startsWith('SELECT') ? [{ password_hash: hash }] : [] }) });
  await assert.rejects(service.updatePassword('invalid', newPassword), { code: 'INVALID_USER_ID' });
  await assert.rejects(service.updatePassword(id, newPassword), { status: 404 });
  await assert.rejects(service.updatePassword(id, newPassword, password, true), { status: 409 });
});

test('user list provides bounded pagination without credentials', async () => {
  const service = createUserService({ query: async (sql, parameters) => {
    assert.match(sql, /LIMIT 51 OFFSET/);
    assert.doesNotMatch(sql, /password_hash/);
    assert.deepEqual(parameters, [50]);
    return { rows: Array.from({ length: 51 }, () => ({ id })) };
  } });
  const result = await service.listUsers(50);
  assert.equal(result.users.length, 50);
  assert.equal(result.hasMore, true);
});

test('HTTP authorization, password changes and session revocation work outside demo mode', async () => {
  let hash = await bcrypt.hash(password, 4);
  let version = 0;
  const customerId = '33333333-3333-4333-8333-333333333333';
  const database = { query: async (sql, parameters) => {
    if (sql.includes('WHERE user_account.id') && sql.includes('companyStatus')) {
      if (parameters[0] === customerId) return { rows: [{ role: 'customer', companyId, companyStatus: 'active', tokenVersion: 0 }] };
      return { rows: [{ role: 'platform_admin', companyId: null, tokenVersion: version }] };
    }
    if (sql.startsWith('SELECT password_hash')) return { rows: [{ password_hash: hash }] };
    if (sql.includes('UPDATE app_users SET password_hash')) {
      hash = parameters[1]; version++; return { rows: [{ id }] };
    }
    if (sql.includes('FROM app_users u')) return { rows: [{ id, email: 'admin@example.com' }] };
    throw new Error('Unexpected query');
  } };
  const app = createApp({ database, jwtSecret: secret, demoMode: false });
  const server = app.listen(0);
  const token = (role = 'platform_admin', tokenVersion = version) => jwt.sign({ sub: role === 'customer' ? customerId : id, role, companyId: role === 'customer' ? companyId : null, tokenVersion }, secret, {
    issuer: 'fast-price-v2', audience: 'fast-price-v2', expiresIn: '1h',
  });
  const base = `http://127.0.0.1:${server.address().port}/api/v2`;
  const adminToken = token();
  try {
    assert.equal((await fetch(`${base}/admin/users`)).status, 401);
    const customerHeaders = { Authorization: `Bearer ${token('customer', 0)}`, 'Content-Type': 'application/json' };
    assert.equal((await fetch(`${base}/admin/users`, { headers: customerHeaders })).status, 403);
    assert.equal((await fetch(`${base}/admin/users`, { method: 'POST', headers: customerHeaders, body: '{}' })).status, 403);
    assert.equal((await fetch(`${base}/admin/users/${id}/password`, { method: 'PATCH', headers: customerHeaders, body: '{}' })).status, 403);
    assert.equal((await fetch(`${base}/admin/users`, { headers: { Authorization: `Bearer ${adminToken}` } })).status, 200);
    const change = await fetch(`${base}/auth/password`, {
      method: 'PATCH', headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword: password, newPassword, userId: companyId }),
    });
    assert.equal(change.status, 204);
    assert.equal(await bcrypt.compare(newPassword, hash), true);
    assert.equal((await fetch(`${base}/admin/users`, { headers: { Authorization: `Bearer ${adminToken}` } })).status, 401);
    const invalid = await fetch(`${base}/admin/users/invalid/password`, {
      method: 'PATCH', headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ newPassword }),
    });
    assert.equal(invalid.status, 400);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
