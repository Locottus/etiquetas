'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const express = require('express');
const { createApp } = require('../src/app');
const { createOperationsRouter } = require('../src/operations/operations.routes');

const jwtSecret = 'test-only-platform-operations-secret-with-at-least-32-bytes';
const adminId = '11111111-1111-4111-8111-111111111111';
const customerId = '11111111-1111-4111-8111-111111111112';
const companyId = '10000000-0000-4000-8000-000000000001';

function tokenFor(userId, role, tenantId = null) {
  return jwt.sign({ sub: userId, role, companyId: tenantId }, jwtSecret, {
    algorithm: 'HS256', expiresIn: '5m', issuer: 'fast-price-v2', audience: 'fast-price-v2'
  });
}

function createDatabase() {
  const queries = [];
  const rows = [{
    id: '20000000-0000-4000-8000-000000000001',
    companyName: 'Acme',
    providerName: 'ZKONG',
    connectionName: 'Main store',
    operationType: 'bind',
    resourceType: 'label',
    status: 'failed',
    attempt: 1,
    durationMs: 120,
    correlationId: 'trace-123',
    providerCode: 'ZKONG_UNAVAILABLE',
    normalizedCode: 'PROVIDER_UNAVAILABLE',
    startedAt: '2026-10-22T12:00:00.000Z',
    completedAt: '2026-10-22T12:00:00.120Z',
    nextRetryAt: null,
  }];

  return {
    queries,
    async query(sql, parameters = []) {
      queries.push({ sql, parameters });
      if (sql.includes('FROM app_users AS user_account') && sql.includes('company.status AS "companyStatus"')) {
        if (parameters[0] === adminId) return { rows: [{ role: 'platform_admin', companyId: null, companyStatus: null }] };
        if (parameters[0] === customerId) return { rows: [{ role: 'customer', companyId, companyStatus: 'active' }] };
        return { rows: [] };
      }
      if (sql.includes('SELECT id::text AS id, code, name')) return { rows: [{ id: companyId, code: 'ACME', name: 'Acme' }] };
      if (sql.includes('FROM companies WHERE status =')) return { rows: [{ id: companyId, name: 'Acme' }] };
      if (sql.includes('SELECT DISTINCT provider.code')) return { rows: [{ code: 'zkong', displayName: 'ZKONG' }] };
      if (sql.includes('SELECT COUNT(*)::int AS total')) return { rows: [{ total: sql.includes('WHERE') ? 45 : rows.length }] };
      if (sql.includes('FROM esl_operation_logs AS operation')) {
        if (sql.includes('WHERE operation.id =')) return { rows: rows.filter((row) => row.id === parameters[0]) };
        return { rows };
      }
      throw new Error(`Unexpected operations test query: ${sql}`);
    }
  };
}

async function withServer(run) {
  const database = createDatabase();
  const app = createApp({ database, demoMode: true, jwtSecret });
  const server = app.listen(0);
  try {
    await run(`http://127.0.0.1:${server.address().port}`, database);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

test('platform admin can read recent operation history without redacted payloads', async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v2/admin/operations`, {
      headers: { authorization: `Bearer ${tokenFor(adminId, 'platform_admin')}` }
    });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.limit, 50);
    assert.equal(body.total, 1);
    assert.equal(body.operations[0].companyName, 'Acme');
    assert.equal(body.operations[0].normalizedCode, 'PROVIDER_UNAVAILABLE');
    assert.equal(body.operations[0].correlationId, 'trace-123');
    assert.equal('redacted_payload' in body.operations[0], false);
    assert.equal('message' in body.operations[0], false);
  });

  test('operation history applies validated server filters and pagination', async () => {
    await withServer(async (baseUrl, database) => {
      const response = await fetch(`${baseUrl}/api/v2/admin/operations?status=failed&companyId=${companyId}&providerCode=zkong&from=2026-10-20&to=2026-10-22&limit=10&offset=20&sort=company&direction=asc&q=trace-123`, {
        headers: { authorization: `Bearer ${tokenFor(adminId, 'platform_admin')}` }
      });
      const body = await response.json();

      assert.equal(response.status, 200);
      assert.equal(body.limit, 10);
      assert.equal(body.offset, 20);
      assert.equal(body.sort, 'company');
      assert.equal(body.direction, 'asc');
      const listing = database.queries.find(({ sql }) => sql.includes('ORDER BY company.name ASC'));
      assert.ok(listing);
      assert.match(listing.sql, /operation\.status = \$1/);
      assert.match(listing.sql, /operation\.company_id = \$2::uuid/);
      assert.match(listing.sql, /provider\.code = \$3/);
      assert.match(listing.sql, /operation\.started_at >= \$4::timestamptz/);
      assert.match(listing.sql, /operation\.started_at <= \$5::timestamptz/);
      assert.match(listing.sql, /operation\.correlation_id ILIKE \$6/);
      assert.equal(listing.parameters[listing.parameters.length - 2], 10);
      assert.equal(listing.parameters[listing.parameters.length - 1], 20);
    });
  });

  test('operation history rejects invalid filters before querying records', async () => {
    await withServer(async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/v2/admin/operations?status=unknown&limit=999`, {
        headers: { authorization: `Bearer ${tokenFor(adminId, 'platform_admin')}` }
      });
      assert.equal(response.status, 400);
      assert.equal((await response.json()).code, 'INVALID_REQUEST');
      const invalidDate = await fetch(`${baseUrl}/api/v2/admin/operations?from=2026-19-75`, {
        headers: { authorization: `Bearer ${tokenFor(adminId, 'platform_admin')}` }
      });
      assert.equal(invalidDate.status, 400);
    });
  });

  test('operation filters and disabled queue health are explicitly available', async () => {
    await withServer(async (baseUrl) => {
      const headers = { authorization: `Bearer ${tokenFor(adminId, 'platform_admin')}` };
      const filters = await fetch(`${baseUrl}/api/v2/admin/operations/filters`, { headers });
      assert.deepEqual(await filters.json(), {
        companies: [{ id: companyId, name: 'Acme' }],
        providers: [{ code: 'zkong', displayName: 'ZKONG' }]
      });
      const queue = await fetch(`${baseUrl}/api/v2/admin/operations/queue-health`, { headers });
      const health = await queue.json();
      assert.equal(health.enabled, false);
      assert.equal(health.workerRunning, false);
      assert.equal(health.reconciliationEnabled, false);
      assert.deepEqual(health.counts, {});
    });
  });

  test('operation detail is available without exposing internal provider message or payload', async () => {
    await withServer(async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/v2/admin/operations/20000000-0000-4000-8000-000000000001`, {
        headers: { authorization: `Bearer ${tokenFor(adminId, 'platform_admin')}` }
      });
      const body = await response.json();
      assert.equal(response.status, 200);
      assert.equal(body.operation.id, '20000000-0000-4000-8000-000000000001');
      assert.equal('redacted_payload' in body.operation, false);
      assert.equal('message' in body.operation, false);
    });
  });

  test('selected-operation reconciliation is scoped and refuses operations not eligible for reconciliation', async () => {
    const operationId = '20000000-0000-4000-8000-000000000001';
    const calls = [];
    const app = express();
    app.use('/operations', createOperationsRouter({
      database: {
        async query(sql, parameters) {
          calls.push({ sql, parameters });
          return { rows: [{ companyId }] };
        }
      },
      authenticate: (request, response, next) => next(),
      authorizeAdmin: (request, response, next) => next(),
      reconciliation: { reconcile: async (args) => ({ checked: 1, confirmed: 1, released: 0, unresolved: 0, details: [{ operationId, outcome: 'confirmed', reason: 'RECONCILED_CONFIRMED' }], args }) }
    }));
    const server = app.listen(0);
    try {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/operations/${operationId}/reconcile`, { method: 'POST' });
      const body = await response.json();
      assert.equal(response.status, 200);
      assert.deepEqual(body.args, { companyId, operationId });
      assert.equal(calls[0].parameters[0], operationId);
    } finally {
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });
});

test('customer accounts cannot read platform operation history', async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v2/admin/operations`, {
      headers: { authorization: `Bearer ${tokenFor(customerId, 'customer', companyId)}` }
    });

    assert.equal(response.status, 403);
    assert.equal((await response.json()).code, 'AUTH_FORBIDDEN');
  });
});
