'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { normalizeEmail, createEmailService } = require('../src/email/email.service');
const { createEmailRouter } = require('../src/email/email.routes');
const { createSendgridTransport } = require('../src/email/sendgrid-transport');

const sender = 'verified@example.com';
const message = { to: 'recipient@example.com', subject: 'V2 test', text: 'Test content' };

test('email validates sender, recipients, content and bounded canonical attachments', () => {
  assert.deepEqual(normalizeEmail(message, sender), { from: sender, ...message, to: [message.to] });
  for (const input of [{ ...message, from: 'forged@example.com' }, { ...message, to: ['bad-address'] },
    { ...message, subject: 'header\r\ninjection' }, { ...message, text: '' }, { ...message, MAIL_SECRET: 'not-supported' },
    { ...message, attachments: [{ filename: '../test.txt', content: 'eA==' }] },
    { ...message, attachments: [{ filename: 'test.txt', content: 'not base64' }] },
    { ...message, bcc: message.to }]) assert.throws(() => normalizeEmail(input, sender));
  const normalized = normalizeEmail({ ...message, attachments: [{ filename: 'test.txt', content: 'eA==' }] }, sender);
  assert.equal(normalized.attachments[0].disposition, 'attachment');
});

test('email remains optional and does not enqueue without explicit configuration', async () => {
  const service = createEmailService({ database: null, environment: {} });
  assert.deepEqual(service.health(), { enabled: false, configured: false, provider: 'sendgrid' });
  await assert.rejects(service.enqueue({ input: message, idempotencyKey: 'test-key-123' }), { code: 'EMAIL_DISABLED' });
  const configured = createEmailService({ database: null, environment: { V2_EMAIL_ENABLED: 'true', V2_SENDGRID_API_KEY: 'SG.test-only', V2_EMAIL_FROM: sender } });
  assert.equal(configured.health().configured, true);
});

test('mail API requires admin authentication and preserves the reference send-mail alias', async () => {
  const calls = [];
  const app = express();
  app.use(express.json());
  app.use('/api/v2/admin/mail', createEmailRouter({
    service: { health: () => ({ enabled: true }), enqueue: async (args) => { calls.push(args); return { id: 'queued', status: 'queued' }; } },
    authenticate: (request, response, next) => {
      if (!request.get('authorization')) return response.sendStatus(401);
      request.auth = { sub: 'test-admin', role: request.get('authorization') };
      next();
    },
    authorizeAdmin: (request, response, next) => request.auth.role === 'admin' ? next() : response.sendStatus(403),
  }));
  const server = app.listen(0);
  const url = `http://127.0.0.1:${server.address().port}/api/v2/admin/mail/send-mail`;
  try {
    assert.equal((await fetch(url, { method: 'POST' })).status, 401);
    assert.equal((await fetch(url, { method: 'POST', headers: { authorization: 'customer' } })).status, 403);
    assert.equal((await fetch(url, { method: 'POST', headers: { authorization: 'admin', 'content-type': 'application/json', 'idempotency-key': 'reference-key' }, body: JSON.stringify(message) })).status, 202);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].idempotencyKey, 'reference-key');
  } finally { await new Promise((resolve) => server.close(resolve)); }
});

test('SendGrid transport uses its fixed HTTPS API without following redirects or exposing errors', async () => {
  let request;
  const transport = createSendgridTransport({ apiKey: 'test-only-key', fetcher: async (url, options) => {
    request = { url, options };
    return { status: 202, headers: new Headers({ 'x-message-id': 'test-message-id' }) };
  } });
  const receipt = await transport.send(normalizeEmail({ ...message, replyTo: sender }, sender));
  assert.equal(receipt[0].statusCode, 202);
  assert.equal(request.url, 'https://api.sendgrid.com/v3/mail/send');
  assert.equal(request.options.redirect, 'error');
  assert.ok(request.options.signal instanceof AbortSignal);
  assert.deepEqual(JSON.parse(request.options.body).personalizations[0].to, [{ email: message.to }]);
  const rejected = createSendgridTransport({ apiKey: 'test-only-key', fetcher: async () => ({ status: 429 }) });
  await assert.rejects(rejected.send(normalizeEmail(message, sender)), { code: 429 });
});

test('oversized email JSON returns 413 and a correlation id instead of an internal error', async () => {
  const { createApp } = require('../src/app');
  const server = createApp({ database: null, demoMode: false, productionRegistry: null }).listen(0);
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v2/admin/mail/send-email`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ html: 'a'.repeat(1024 * 1024) }),
    });
    assert.equal(response.status, 413);
    const problem = await response.json();
    assert.equal(problem.code, 'REQUEST_TOO_LARGE');
    assert.equal(problem.correlationId, response.headers.get('x-correlation-id'));
    assert.ok(problem.correlationId);
  } finally { await new Promise((resolve) => server.close(resolve)); }
});