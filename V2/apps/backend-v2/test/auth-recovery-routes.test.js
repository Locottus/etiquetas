'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { once } = require('node:events');
const { createAuthRouter } = require('../src/auth/auth.routes');

test('password recovery routes are registered and invoke the auth service', async (t) => {
  const calls = [];
  const app = express();
  app.use(express.json());
  app.use('/api/v2/auth', createAuthRouter({
    service: {
      async requestPasswordReset(email) {
        calls.push({ action: 'request', email });
      },
      async resetPassword(token, newPassword) {
        calls.push({ action: 'reset', token, newPassword });
        return true;
      },
    },
    authenticate: (_request, _response, next) => next(),
  }));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));

  const baseUrl = `http://127.0.0.1:${server.address().port}/api/v2/auth/password`;
  const request = await fetch(`${baseUrl}/forgot`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'customer@example.com' }),
  });
  assert.equal(request.status, 202);
  assert.deepEqual(await request.json(), { accepted: true });

  const reset = await fetch(`${baseUrl}/reset`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token: 'single-use-token', newPassword: 'new-secure-password' }),
  });
  assert.equal(reset.status, 204);
  assert.deepEqual(calls, [
    { action: 'request', email: 'customer@example.com' },
    { action: 'reset', token: 'single-use-token', newPassword: 'new-secure-password' },
  ]);
});

test('login rate limiting publishes a single sanitized operational event per window', async (t) => {
  const published = [];
  const app = express();
  app.use(express.json());
  app.use('/api/v2/auth', createAuthRouter({
    service: { async login() { return null; } },
    authenticate: (_request, _response, next) => next(),
    notifications: { async publishOperational(event) { published.push(event); } },
  }));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));

  const url = `http://127.0.0.1:${server.address().port}/api/v2/auth/login`;
  const responses = [];
  for (let attempt = 0; attempt < 12; attempt++) {
    responses.push(await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'customer@example.com', password: 'valid-test-password' }),
    }));
  }

  assert.equal(responses[9].status, 401);
  assert.equal(responses[10].status, 429);
  assert.equal(responses[11].status, 429);
  assert.equal(published.length, 1);
  assert.equal(published[0].type, 'auth.login_rate_limited');
  assert.deepEqual(Object.keys(published[0]).sort(), ['correlationId', 'eventId', 'type']);
});
