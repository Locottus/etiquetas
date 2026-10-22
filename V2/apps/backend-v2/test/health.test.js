'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { app, createApp } = require('../src/app');
const { version } = require('../package.json');

test('API root returns V1-style metadata with and without a trailing slash', async () => {
  const server = createApp({ database: null, demoMode: false }).listen(0);

  try {
    for (const path of ['/api/v2', '/api/v2/']) {
      const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
        headers: { 'x-correlation-id': 'test-root-1' },
      });
      assert.equal(response.status, 200);
      assert.match(response.headers.get('content-type'), /application\/json/);
      assert.equal(response.headers.get('x-correlation-id'), 'test-root-1');
      assert.deepEqual(await response.json(), {
        success: true,
        data: { name: 'esl-backend-v2', version },
        requestId: 'test-root-1',
      });
    }
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});

test('API root generates a request ID matching the correlation header', async () => {
  const server = createApp({ database: null, demoMode: false }).listen(0);

  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v2/`);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.match(body.requestId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.equal(body.requestId, response.headers.get('x-correlation-id'));
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});

test('health endpoint responds with service status and correlation id', async () => {
  const server = app.listen(0);

  try {
    const address = server.address();
    const response = await fetch(`http://127.0.0.1:${address.port}/api/v2/health`, {
      headers: { 'x-correlation-id': 'test-correlation-1' },
    });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-correlation-id'), 'test-correlation-1');
    assert.equal(body.service, 'backend-v2');
    assert.equal(body.correlationId, 'test-correlation-1');
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});

test('unknown routes return canonical problem details', async () => {
  const server = app.listen(0);

  try {
    const address = server.address();
    const response = await fetch(`http://127.0.0.1:${address.port}/missing`);
    const body = await response.json();

    assert.equal(response.status, 404);
    assert.match(response.headers.get('content-type'), /application\/problem\+json/);
    assert.equal(body.code, 'RESOURCE_NOT_FOUND');
    assert.ok(body.correlationId);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});

test('readiness checks the database connection', async () => {
  const appWithDatabase = createApp({ database: { query: async () => ({ rows: [{ '?column?': 1 }] }) } });
  const server = appWithDatabase.listen(0);

  try {
    const address = server.address();
    const response = await fetch(`http://127.0.0.1:${address.port}/api/v2/ready`);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.database, 'ok');
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });

  }
});

test('simulator onboarding and domain routes remain unavailable outside demo mode', async () => {
  const server = createApp({ database: null, demoMode: false }).listen(0);
  try {
    for (const [path, method] of [
      ['/admin/adapters', 'GET'], ['/admin/stores', 'GET'], ['/admin/providers', 'POST'],
      ['/admin/connections', 'POST'], ['/admin/labels', 'POST'], ['/customer/bindings', 'POST'],
      ['/admin/labels/50000000-0000-4000-8000-000000000001/enroll-target', 'POST'],
    ]) {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v2${path}`, { method });
      assert.equal(response.status, 404);
      assert.equal((await response.json()).code, 'RESOURCE_NOT_FOUND');
    }
  } finally { await new Promise((resolve) => server.close(resolve)); }
});