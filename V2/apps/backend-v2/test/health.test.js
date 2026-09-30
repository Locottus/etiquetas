'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { app, createApp } = require('../src/app');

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