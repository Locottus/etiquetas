'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { createApp } = require('../src/app');
const express = require('express');
const { createDemoRouter } = require('../src/demo/demo.routes');
const { createAuthenticationMiddleware, requireRoles } = require('../src/auth/auth.middleware');
const { createResourceAssignmentRouter } = require('../src/production/resource-assignment.routes');
const { createAsyncImportRouter } = require('../src/production/async-import.routes');

const jwtSecret = 'test-only-platform-support-secret-with-at-least-32-bytes';
const adminId = '11111111-1111-4111-8111-111111111111';
const customerId = '11111111-1111-4111-8111-111111111112';
const companyId = '10000000-0000-4000-8000-000000000001';
const otherCompanyId = '10000000-0000-4000-8000-000000000002';

function tokenFor(userId, role, tenantId) {
  return jwt.sign({ sub: userId, role, companyId: tenantId }, jwtSecret, {
    algorithm: 'HS256', expiresIn: '5m', issuer: 'fast-price-v2', audience: 'fast-price-v2'
  });
}

function createDatabase() {
  const audit = [];
  const companies = new Map([
    [companyId, { id: companyId, code: 'DEMO', name: 'Demo company' }],
    [otherCompanyId, { id: otherCompanyId, code: 'OTHER', name: 'Other company' }]
  ]);
  const database = {
    audit,
    async query(sql, parameters = []) {
      if (sql.includes('workspace-counts')) return { rows: [{ products: database.products?.length ?? 0, labels: database.labels?.length ?? 0, bindings: 0 }] };
      if (sql.includes('FROM app_users AS user_account') && sql.includes('company.status AS "companyStatus"')) {
        if (parameters[0] === adminId) return { rows: [{ role: 'platform_admin', companyId: null, companyStatus: null }] };
        if (parameters[0] === customerId) return { rows: [{ role: 'customer', companyId, companyStatus: 'active' }] };
        return { rows: [] };
      }
      if (sql.includes('SELECT id::text FROM companies WHERE id = $1::uuid AND status =')) {
        return { rows: companies.has(parameters[0]) ? [{ id: parameters[0] }] : [] };
      }
      if (sql.includes('INSERT INTO platform_admin_customer_access_logs')) {
        audit.push({ id: parameters[0], actorUserId: parameters[1], companyId: parameters[2], eventType: parameters[3], requestPath: parameters[5] });
        return { rows: [{ id: parameters[0] }], rowCount: 1 };
      }
      if (sql.includes('UPDATE platform_admin_customer_access_logs SET response_status')) {
        const event = audit.find((entry) => entry.id === parameters[0]);
        if (event) event.responseStatus = parameters[1];
        return { rows: [], rowCount: event ? 1 : 0 };
      }
      if (sql.includes('SELECT id::text, code, name FROM companies WHERE id = $1::uuid')) {
        const company = companies.get(parameters[0]);
        return { rows: company ? [company] : [] };
      }
      if (sql.includes('SELECT id::text, code, name') && sql.includes('FROM companies') && sql.includes('ORDER BY name')) {
        return { rows: [...companies.values()] };
      }
      if (sql.includes('FROM esl_connections AS connection') && sql.includes('WHERE connection.company_id = $1::uuid')) return { rows: database.connections ?? [] };
      if (sql.includes('FROM products WHERE company_id = $1::uuid')) return { rows: (database.products ?? []).slice(parameters[2] ?? 0, (parameters[2] ?? 0) + (parameters[1] ?? 50)) };
      if (sql.includes('FROM labels AS label') && sql.includes('WHERE label.company_id = $1::uuid')) return { rows: (database.labels ?? []).slice(parameters[2] ?? 0, (parameters[2] ?? 0) + (parameters[1] ?? 50)) };
      throw new Error(`Unexpected support test query: ${sql}`);
    }
  };
  return database;
}

async function withServer(run) {
  const database = createDatabase();
  const app = createApp({ database, demoMode: true, jwtSecret });
  const server = app.listen(0);
  try {
    const address = server.address();
    await run(`http://127.0.0.1:${address.port}`, database);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

test('platform admin must choose a company before opening Customer workspace', async () => {
  await withServer(async (baseUrl, database) => {
    const response = await fetch(`${baseUrl}/api/v2/customer/workspace`, {
      headers: { authorization: `Bearer ${tokenFor(adminId, 'platform_admin', null)}` }
    });

    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, 'COMPANY_SCOPE_REQUIRED');
    assert.equal(database.audit.length, 0);
  });
});

test('platform admin can open an explicitly scoped company and the access is audited', async () => {
  await withServer(async (baseUrl, database) => {
    const response = await fetch(`${baseUrl}/api/v2/customer/workspace?companyId=${companyId}`, {
      headers: { authorization: `Bearer ${tokenFor(adminId, 'platform_admin', null)}` }
    });
    const workspace = await response.json();
    await new Promise((resolve) => setImmediate(resolve));

    assert.equal(response.status, 200);
    assert.equal(workspace.company.id, companyId);
    assert.equal(database.audit.length, 1);
    assert.equal(database.audit[0].actorUserId, adminId);
    assert.equal(database.audit[0].companyId, companyId);
    assert.equal(database.audit[0].eventType, 'customer_workspace_viewed');
    assert.equal(database.audit[0].responseStatus, 200);
  });
});

test('customer cannot override the company scope from its signed-in account', async () => {
  await withServer(async (baseUrl, database) => {
    const response = await fetch(`${baseUrl}/api/v2/customer/workspace?companyId=${otherCompanyId}`, {
      headers: { authorization: `Bearer ${tokenFor(customerId, 'customer', companyId)}` }
    });

    assert.equal(response.status, 403);
    assert.equal((await response.json()).code, 'TENANT_SCOPE_OVERRIDE_FORBIDDEN');
    assert.equal(database.audit.length, 0);
  });
});

test('workspace exposes effective capabilities and lifecycle action flags, never raw overrides', async () => {
  await withServer(async (baseUrl, database) => {
    database.connections = [
      { id: 'active-account', adapterKey: 'zkong', status: 'active', providerEnabled: true,
        capabilities: { products: true, bindings: false, unbinding: true }, capabilityOverrides: { bindings: true, unbinding: false } },
      { id: 'disabled-account', adapterKey: 'zkong', status: 'active', providerEnabled: false,
        capabilities: { products: true, bindings: true, unbinding: true }, capabilityOverrides: {} },
      { id: 'missing-adapter', adapterKey: 'not-installed', status: 'active', providerEnabled: true,
        capabilities: { products: true, bindings: true, unbinding: true }, capabilityOverrides: {} },
    ];
    const response = await fetch(`${baseUrl}/api/v2/customer/workspace`, {
      headers: { authorization: `Bearer ${tokenFor(customerId, 'customer', companyId)}` },
    });
    assert.equal(response.status, 200);
    const { connections } = await response.json();
    assert.equal(connections[0].capabilities.bindings, false);
    assert.equal(connections[0].capabilities.unbinding, false);
    assert.equal(connections[0].canBind, false);
    assert.equal(connections[0].canUnbind, false);
    assert.equal(connections[1].canUnbind, false);
    assert.equal(connections[2].canBind, false);
    assert.deepEqual(connections[2].capabilities, {});
    assert.equal('capabilityOverrides' in connections[0], false);
  });
});

test('workspace defaults to bounded pages and exposes independent continuation without accepting invalid limits', async () => {
  await withServer(async (baseUrl, database) => {
    database.products = Array.from({ length: 150 }, (_, index) => ({ id: `product-${index}` }));
    database.labels = Array.from({ length: 150 }, (_, index) => ({ id: `label-${index}` }));
    const headers = { authorization: `Bearer ${tokenFor(customerId, 'customer', companyId)}` };
    const first = await (await fetch(`${baseUrl}/api/v2/customer/workspace`, { headers })).json();
    assert.equal(first.products.length, 50);
    assert.equal(first.labels.length, 50);
    assert.equal(first.pagination.products.nextOffset, 50);
    const second = await (await fetch(`${baseUrl}/api/v2/customer/workspace?productOffset=50&labelOffset=100`, { headers })).json();
    assert.equal(second.products[0].id, 'product-50');
    assert.equal(second.labels[0].id, 'label-100');
    assert.equal(second.pagination.labels.hasMore, false);
    for (const query of ['pageSize=0', 'pageSize=10000', 'productOffset=-1', 'labelOffset=1.5']) {
      assert.equal((await fetch(`${baseUrl}/api/v2/customer/workspace?${query}`, { headers })).status, 400);
    }
  });
});

test('neutral synchronization and price routes derive company scope and reject forged routing', async () => {
  const database = createDatabase();
  const calls = [];
  const app = express();
  app.use(express.json());
  app.use('/api/v2', createDemoRouter({ database, registry: { list: () => [] }, mode: 'production',
    authenticate: createAuthenticationMiddleware({ jwtSecret, database }), authorizeAdmin: requireRoles('platform_admin'), authorizeCustomer: requireRoles('customer'),
    productSync: {
      enqueue: async (args) => { calls.push(args); return { queued: 2 }; },
      updatePrice: async (args) => { calls.push(args); return { providerSync: 'queued' }; },
      status: async () => ({ total: 2, pending: 2, synced: 0, failed: 0 }),
    },
  }));
  const server = app.listen(0);
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/v2/customer`;
  const headers = { authorization: `Bearer ${tokenFor(customerId, 'customer', companyId)}`, 'content-type': 'application/json' };
  try {
    assert.equal((await fetch(`${baseUrl}/product-sync`, { method: 'POST', headers, body: '{}' })).status, 202);
    assert.equal(calls[0].companyId, companyId);
    assert.equal((await fetch(`${baseUrl}/product-sync`, { method: 'POST', headers, body: JSON.stringify({ companyId: otherCompanyId }) })).status, 403);
    assert.equal((await fetch(`${baseUrl}/product-sync`, { method: 'POST', headers, body: JSON.stringify({ connectionId: 'forged' }) })).status, 400);
    assert.equal((await fetch(`${baseUrl}/products/${companyId}/price`, { method: 'PUT', headers, body: '{"price":12}' })).status, 202);
    assert.equal(calls[1].companyId, companyId);
    assert.equal((await fetch(`${baseUrl}/products/${companyId}/price`, { method: 'PUT', headers, body: '{"price":12,"providerCode":"forged"}' })).status, 400);
    assert.equal(calls.length, 2);
    assert.equal((await fetch(`${baseUrl}/product-sync`, { headers: { authorization: `Bearer ${tokenFor(adminId, 'platform_admin', null)}` } })).status, 403);
  } finally { await new Promise((resolve) => server.close(resolve)); }
});

test('resource assignment API rejects customers and routing overrides and reports each label independently', async () => {
  const database = createDatabase();
  const calls = [];
  const app = express();
  app.use(express.json());
  app.use('/api/v2/admin/companies/:companyId/label-resource-assignments', createResourceAssignmentRouter({
    authenticate: createAuthenticationMiddleware({ jwtSecret, database }), authorizeAdmin: requireRoles('platform_admin'),
    service: { enqueue: async (args) => {
      calls.push(args);
      if (args.labelId === otherCompanyId) throw Object.assign(new Error('foreign'), { status: 409, code: 'RESOURCE_SCOPE_MISMATCH' });
      return { id: adminId, labelId: args.labelId, status: 'queued' };
    }, status: async () => [], targets: async () => [] },
  }));
  const server = app.listen(0);
  const url = `http://127.0.0.1:${server.address().port}/api/v2/admin/companies/${companyId}/label-resource-assignments`;
  const input = { labelIds: [companyId, otherCompanyId], resourceId: adminId, kind: 'template', idempotencyKey: 'resource-api-test' };
  try {
    const customer = { authorization: `Bearer ${tokenFor(customerId, 'customer', companyId)}`, 'content-type': 'application/json' };
    const admin = { authorization: `Bearer ${tokenFor(adminId, 'platform_admin', null)}`, 'content-type': 'application/json' };
    assert.equal((await fetch(url, { method: 'POST', headers: customer, body: JSON.stringify(input) })).status, 403);
    assert.equal((await fetch(url, { method: 'POST', headers: admin, body: JSON.stringify({ ...input, connectionId: otherCompanyId }) })).status, 400);
    const response = await fetch(url, { method: 'POST', headers: admin, body: JSON.stringify(input) });
    assert.equal(response.status, 202);
    assert.deepEqual((await response.json()).results.map((result) => result.status), ['queued', 'rejected']);
    assert.ok(calls.every((call) => call.companyId === companyId && call.actor.id === adminId));
    assert.equal((await fetch(`${url}?connectionId=bad&storeId=bad`, { headers: admin })).status, 400);
  } finally { await new Promise((resolve) => server.close(resolve)); }
});

test('async upload authenticates administrators before reading files and returns a job without importing inline', async () => {
  const database = createDatabase();
  const calls = [];
  const app = express();
  app.use('/api/v2/admin/companies/:companyId/imports', createAsyncImportRouter({
    authenticate: createAuthenticationMiddleware({ jwtSecret, database }), authorizeAdmin: requireRoles('platform_admin'),
    service: { enqueue: async (args) => { calls.push(args); return { id: adminId, status: 'queued' }; } },
  }));
  const server = app.listen(0);
  const url = `http://127.0.0.1:${server.address().port}/api/v2/admin/companies/${companyId}/imports/products?storeId=${otherCompanyId}&commit=true`;
  const headers = { authorization: `Bearer ${tokenFor(adminId, 'platform_admin', null)}`, 'content-type': 'application/octet-stream', 'x-file-name': 'products.csv', 'idempotency-key': 'async-upload-key' };
  try {
    assert.equal((await fetch(url, { method: 'POST', headers: { ...headers, authorization: `Bearer ${tokenFor(customerId, 'customer', companyId)}` }, body: 'file' })).status, 403);
    const response = await fetch(url, { method: 'POST', headers, body: 'gtin,title,price\nP,Product,1' });
    assert.equal(response.status, 202);
    assert.match(response.headers.get('location'), /\/imports\//);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].requestedBy, adminId);
    assert.equal(calls[0].companyId, companyId);
    assert.ok(Buffer.isBuffer(calls[0].buffer));
  } finally { await new Promise((resolve) => server.close(resolve)); }
});
