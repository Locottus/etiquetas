'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes, randomUUID } = require('node:crypto');
const express = require('express');
const jwt = require('jsonwebtoken');
const { createAuthenticationMiddleware, requireRoles } = require('../src/auth/auth.middleware');
const { createLifecycleRouter } = require('../src/production/lifecycle.routes');
const { createLifecycleService, LifecycleError } = require('../src/production/lifecycle.service');

const jwtSecret = 'test-only-lifecycle-secret-with-at-least-32-bytes!!';
const adminId = '11111111-1111-4111-8111-111111111111';
const customerId = '11111111-1111-4111-8111-111111111112';
const companyId = '10000000-0000-4000-8000-000000000001';
const tokenFor = (sub, role, tenant) => jwt.sign({ sub, role, companyId: tenant }, jwtSecret, { algorithm: 'HS256', expiresIn: '5m', issuer: 'fast-price-v2', audience: 'fast-price-v2' });

test('lifecycle API requires platform admin, a reason to deactivate and valid IDs, and passes the actor', async () => {
  const database = {
    async query(sql, parameters) {
      if (sql.includes('FROM app_users AS user_account')) {
        if (parameters[0] === adminId) return { rows: [{ role: 'platform_admin', companyId: null, companyStatus: null }] };
        if (parameters[0] === customerId) return { rows: [{ role: 'customer', companyId, companyStatus: 'active' }] };
        return { rows: [] };
      }
      throw new Error(`Unexpected query: ${sql}`);
    },
  };
  const calls = [];
  const service = {
    setCompanyStatus: async (args) => { calls.push(args); return { id: args.companyId, status: args.active ? 'active' : 'inactive', changed: true }; },
    setUserStatus: async () => { throw new LifecycleError(409, 'LAST_PLATFORM_ADMIN', 'At least one active platform administrator is required'); },
    setStoreStatus: async () => { throw new LifecycleError(409, 'ENTITY_HAS_ACTIVE_WORK', 'busy', { imports: 1, pendingBindings: 0, activeBindings: 0 }); },
    listProducts: async (args) => { calls.push(args); return { products: [], hasMore: false }; },
  };
  const app = express();
  app.use(express.json());
  app.use('/api/v2/admin', createLifecycleRouter({ service, authenticate: createAuthenticationMiddleware({ jwtSecret, database }), authorizeAdmin: requireRoles('platform_admin') }));
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api/v2/admin`;
  const admin = { authorization: `Bearer ${tokenFor(adminId, 'platform_admin', null)}`, 'content-type': 'application/json' };
  const customer = { authorization: `Bearer ${tokenFor(customerId, 'customer', companyId)}`, 'content-type': 'application/json' };
  const patch = (url, headers, body) => fetch(url, { method: 'PATCH', headers, body: JSON.stringify(body) });
  try {
    assert.equal((await patch(`${base}/companies/${companyId}/status`, { 'content-type': 'application/json' }, { active: false, reason: 'cierre' })).status, 401);
    assert.equal((await patch(`${base}/companies/${companyId}/status`, customer, { active: false, reason: 'cierre' })).status, 403);
    assert.equal((await patch(`${base}/companies/not-a-uuid/status`, admin, { active: false, reason: 'cierre' })).status, 400);
    assert.equal((await patch(`${base}/companies/${companyId}/status`, admin, { active: 'no' })).status, 400);
    const missingReason = await patch(`${base}/companies/${companyId}/status`, admin, { active: false });
    assert.equal(missingReason.status, 400);
    assert.equal((await missingReason.json()).code, 'REASON_REQUIRED');
    assert.equal(calls.length, 0);

    const ok = await patch(`${base}/companies/${companyId}/status`, { ...admin, 'user-agent': 'lifecycle-test' }, { active: false, reason: '  cierre de sucursal ' });
    assert.equal(ok.status, 200);
    assert.equal(calls[0].reason, 'cierre de sucursal');
    assert.equal(calls[0].actor.id, adminId);
    assert.equal(calls[0].context.userAgent, 'lifecycle-test');
    assert.equal((await patch(`${base}/companies/${companyId}/status`, admin, { active: true })).status, 200);

    const last = await patch(`${base}/users/${adminId}/status`, admin, { active: false, reason: 'baja' });
    assert.equal(last.status, 409);
    assert.equal((await last.json()).code, 'LAST_PLATFORM_ADMIN');
    const busy = await patch(`${base}/companies/${companyId}/stores/${companyId}/status`, admin, { active: false, reason: 'cierre' });
    assert.equal(busy.status, 409);
    assert.deepEqual((await busy.json()).details, { imports: 1, pendingBindings: 0, activeBindings: 0 });

    assert.equal((await fetch(`${base}/companies/${companyId}/products?status=deleted`, { headers: admin })).status, 400);
    assert.equal((await fetch(`${base}/companies/${companyId}/products?search=arroz&status=inactive&offset=50`, { headers: admin })).status, 200);
    assert.deepEqual(calls.at(-1), { companyId, search: 'arroz', status: 'inactive', storeId: null, offset: 50 });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

const url = process.env.V2_TEST_DATABASE_URL;
const dbDir = path.join(__dirname, '..', '..', '..', 'infrastructure', 'db');
const read = (...parts) => fs.readFileSync(path.join(dbDir, ...parts), 'utf8');

test('PostgreSQL entity lifecycle', { skip: url ? false : 'V2_TEST_DATABASE_URL not set' }, async (t) => {
  const { Pool } = require('pg');
  const { createProductSyncService } = require('../src/production/product-sync.service');
  const schema = `ltest_${randomBytes(6).toString('hex')}`;
  const root = new Pool({ connectionString: url, max: 1 });
  await root.query(`CREATE SCHEMA ${schema}`);
  const pool = new Pool({ connectionString: url, options: `-c search_path=${schema}`, max: 4 });
  t.after(async () => { await pool.end(); await root.query(`DROP SCHEMA ${schema} CASCADE`); await root.end(); });
  await pool.query(read('fast-price-v2.schema.sql'));
  for (const file of fs.readdirSync(path.join(dbDir, 'migrations')).sort()) {
    if (file !== '003_add_v2_authentication.sql') await pool.query(read('migrations', file));
  }
  await pool.query(read('seeds', '001_zkong_provider.sql'));

  const company = randomUUID(); const store = randomUUID(); const admin = randomUUID(); const admin2 = randomUUID(); const customer = randomUUID();
  await pool.query("INSERT INTO companies (id, code, name) VALUES ($1, 'LC', 'Lifecycle')", [company]);
  await pool.query("INSERT INTO stores (id, company_id, code, name) VALUES ($1, $2, 'S1', 'Store')", [store, company]);
  for (const [id, role, tenant] of [[admin, 'platform_admin', null], [admin2, 'platform_admin', null], [customer, 'customer', company]]) {
    await pool.query("INSERT INTO app_users (id, email, password_hash, display_name, role, company_id) VALUES ($1, $4, 'x', 'u', $2, $3)", [id, role, tenant, `${id}@t.invalid`]);
  }
  const product = randomUUID();
  await pool.query("INSERT INTO products (id, company_id, store_id, sku, gtin, title, price) VALUES ($1, $2, $3, 'P1', 'P1', 'Uno', 5)", [product, company, store]);

  const service = createLifecycleService({ database: pool });
  const actor = { id: admin, role: 'platform_admin' };
  const context = { ip: '127.0.0.1', userAgent: 'test', correlationId: 'lifecycle-it' };
  const rejects = (promise, code) => assert.rejects(promise, (error) => error.code === code);

  await t.test('product deactivation is audited, idempotent and import does not reactivate it', async () => {
    const result = await service.setProductStatus({ companyId: company, productId: product, active: false, reason: 'descontinuado', actor, context });
    assert.equal(result.status, 'inactive');
    assert.equal((await service.setProductStatus({ companyId: company, productId: product, active: false, reason: 'x', actor, context })).changed, false);
    const sync = createProductSyncService({ database: pool, registry: { resolve: () => null, list: () => [] } });
    const summary = await sync.importProductRows({ companyId: company, storeId: store, commit: true, sync: false, correlationId: 'it',
      parsed: { totalRows: 1, errors: [], products: [{ row: 2, code: 'P1', sku: 'P1', gtin: 'P1', title: 'Uno nuevo', price: 7, custFeatures: {} }] } });
    assert.equal(summary.inactive, 1);
    const row = (await pool.query('SELECT status, title FROM products WHERE id = $1', [product])).rows[0];
    assert.deepEqual(row, { status: 'inactive', title: 'Uno nuevo' });
    const audit = (await pool.query("SELECT event_type, reason, actor_user_id::text AS actor FROM admin_entity_audit_logs WHERE entity_id = $1", [product])).rows;
    assert.deepEqual(audit, [{ event_type: 'product_deactivated', reason: 'descontinuado', actor: admin }]);
    assert.equal((await service.history({ entityType: 'product', entityId: product })).length, 1);
  });

  await t.test('in-flight imports block store and company deactivation', async () => {
    const job = randomUUID();
    await pool.query(`INSERT INTO esl_import_jobs (id, company_id, store_id, requested_by, idempotency_key, request_hash, filename, commit_requested, sync_requested, correlation_id)
      VALUES ($1, $2, $3, $4, 'k-lifecycle', 'h', 'f.csv', false, false, 'c')`, [job, company, store, admin]);
    await rejects(service.setStoreStatus({ companyId: company, storeId: store, active: false, reason: 'cierre', actor, context }), 'ENTITY_HAS_ACTIVE_WORK');
    await rejects(service.setCompanyStatus({ companyId: company, active: false, reason: 'cierre', actor, context }), 'ENTITY_HAS_ACTIVE_WORK');
    await pool.query("UPDATE esl_import_jobs SET status = 'cancelled' WHERE id = $1", [job]);
  });

  await t.test('parents must be active before reactivating children', async () => {
    await service.setStoreStatus({ companyId: company, storeId: store, active: false, reason: 'cierre', actor, context });
    await rejects(service.setProductStatus({ companyId: company, productId: product, active: true, actor, context }), 'PARENT_INACTIVE');
    await service.setCompanyStatus({ companyId: company, active: false, reason: 'cierre', actor, context });
    await rejects(service.setStoreStatus({ companyId: company, storeId: store, active: true, actor, context }), 'COMPANY_INACTIVE');
    assert.equal((await service.setUserStatus({ userId: customer, active: true, actor, context })).changed, false);
    await service.setCompanyStatus({ companyId: company, active: true, actor, context });
    await service.setStoreStatus({ companyId: company, storeId: store, active: true, actor, context });
    assert.equal((await service.setProductStatus({ companyId: company, productId: product, active: true, actor, context })).status, 'active');
  });

  await t.test('users: no self change, last admin protected, deactivation revokes tokens', async () => {
    await rejects(service.setUserStatus({ userId: admin, active: false, reason: 'yo', actor, context }), 'SELF_STATUS_CHANGE_FORBIDDEN');
    await service.setUserStatus({ userId: admin2, active: false, reason: 'baja', actor, context });
    await rejects(service.setUserStatus({ userId: admin, active: false, reason: 'baja', actor: { id: customer, role: 'platform_admin' }, context }), 'LAST_PLATFORM_ADMIN');
    const before = (await pool.query('SELECT token_version FROM app_users WHERE id = $1', [customer])).rows[0].token_version;
    await service.setUserStatus({ userId: customer, active: false, reason: 'baja', actor, context });
    const after = (await pool.query('SELECT active, token_version FROM app_users WHERE id = $1', [customer])).rows[0];
    assert.deepEqual(after, { active: false, token_version: before + 1 });
    await service.setCompanyStatus({ companyId: company, active: false, reason: 'cierre', actor, context });
    await rejects(service.setUserStatus({ userId: customer, active: true, actor, context }), 'COMPANY_INACTIVE');
  });

  await t.test('product listing filters by status and search', async () => {
    await pool.query("INSERT INTO products (id, company_id, store_id, sku, gtin, title, price) VALUES ($1, $2, $3, 'P_2', 'P_2', 'Dos 100%', 5)", [randomUUID(), company, store]);
    assert.equal((await service.listProducts({ companyId: company, status: 'active' })).products.length, 2);
    assert.deepEqual((await service.listProducts({ companyId: company, search: '100%' })).products.map((row) => row.sku), ['P_2']);
    assert.equal((await service.listProducts({ companyId: company, search: 'P_', status: 'all' })).products.length, 1);
  });
});
