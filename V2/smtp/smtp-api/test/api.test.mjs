import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { createApp } from '../dist/app.js';
import { loadConfig } from '../dist/config.js';
import { Store } from '../dist/store.js';

const token = process.env.SMTP_TEST_TOKEN || 'test-token-for-local-testing-only-000000000';
function setup(overrides = {}, transportOverride) {
  const config = loadConfig({
    SMTP_API_TOKEN: token, SMTP_PUBLIC_BASE_URL: 'admin.fast-price.com',
    SMTP_SENDER_DOMAIN: 'fast-price.com', SMTP_FROM_EMAIL: 'notificaciones@fast-price.com',
    SMTP_FROM_NAME: 'Notifications', ...overrides
  });
  const store = new Store(':memory:');
  const sent = [];
  const transport = transportOverride ?? {
    async send(mail) { sent.push(mail); return { rejectedCount: 0 }; },
    async verify() {}
  };
  return { app: createApp(config, store, transport), store, sent };
}
const mail = { to: 'recipient@example.com', subject: 'Test', bodyHtml: '<p>Hello</p>' };
const post = (app, path, key, body) => request(app).post(path).set('Authorization', `Bearer ${token}`).set('Idempotency-Key', key).send(body);

test('requires authentication, rejects malformed input and accepts configured token', async () => {
  const { app, store } = setup();
  await request(app).get('/smtp/health').expect(401);
  await request(app).get('/smtp/health').set('Authorization', 'Bearer invalid').expect(401);
  await request(app).get('/smtp/health').set('Authorization', `Bearer ${token}`).expect(200);
  await post(app, '/smtp/api/v1/emails/send', 'invalid', { ...mail, to: 'bad' }).expect(400);
  await request(app).post('/smtp/api/v1/emails/send').set('Authorization', `Bearer ${token}`).send(mail).expect(400);
  store.close();
});

test('submits to, cc, bcc and validates attachments, without duplicate submission', async () => {
  const { app, store, sent } = setup();
  const content = Buffer.from('%PDF-1.4\n%%EOF\n').toString('base64');
  const message = { ...mail, cc: ['copy@example.com'], bcc: 'hidden@example.com', attachments: [{ filename: 'a.pdf', contentType: 'application/pdf', contentBase64: content }] };
  const first = await post(app, '/smtp/api/v1/emails/send', 'abc', message).expect(202);
  assert.equal(first.body.data.status, 'SENT_TO_SMTP');
  await post(app, '/smtp/api/v1/emails/send', 'abc', message).expect(202);
  await post(app, '/smtp/api/v1/emails/send', 'abc', { ...message, subject: 'changed' }).expect(409);
  await post(app, '/smtp/api/v1/emails/send', 'bad-file', { ...message, attachments: [{ filename: 'a.pdf', contentType: 'application/pdf', contentBase64: Buffer.from('not a pdf').toString('base64') }] }).expect(400);
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].bcc, ['hidden@example.com']);
  await request(app).get(`/smtp/api/v1/emails/${first.body.data.messageId}`).set('Authorization', `Bearer ${token}`).expect(200);
  store.close();
});

test('renders template data escaped and isolates invalid bulk items', async () => {
  const { app, store, sent } = setup();
  await post(app, '/smtp/api/v1/emails/send', 'template', { to: 'a@example.com', template: 'welcome', data: { nombre: '<script>', empresa: 'Example' } }).expect(202);
  assert.match(sent[0].html, /&lt;script&gt;/);
  await post(app, '/smtp/api/v1/emails/send', 'template-missing', { to: 'a@example.com', template: 'welcome', data: { nombre: 'x' } }).expect(400);
  const batch = { messages: [mail, { ...mail, to: 'invalid' }, { ...mail, to: 'second@example.com' }] };
  const response = await post(app, '/smtp/api/v1/emails/send-bulk', 'batch', batch).expect(207);
  assert.deepEqual(response.body.data.results.map(x => x.success), [true, false, true]);
  await post(app, '/smtp/api/v1/emails/send-bulk', 'batch', batch).expect(409);
  assert.equal(sent.length, 3);
  store.close();
});

test('SMTP failure and partial rejection never trigger an automatic resend', async () => {
  let calls = 0;
  const { app, store } = setup({}, { async send() { calls++; throw new Error('unavailable'); }, async verify() { throw new Error('unavailable'); } });
  const response = await post(app, '/smtp/api/v1/emails/send', 'offline', mail).expect(502);
  assert.equal(response.body.data.status, 'UNKNOWN');
  await post(app, '/smtp/api/v1/emails/send', 'offline', mail).expect(409);
  await request(app).get('/smtp/api/v1/status').set('Authorization', `Bearer ${token}`).expect(503);
  assert.equal(calls, 1);
  store.close();
  const partial = setup({}, { async send() { return { rejectedCount: 1 }; }, async verify() {} });
  await post(partial.app, '/smtp/api/v1/emails/send', 'partial', mail).expect(502);
  partial.store.close();
});

test('concurrent submissions using the same key send only once', async () => {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  let calls = 0;
  const { app, store } = setup({}, {
    async send() { calls++; await pending; return { rejectedCount: 0 }; },
    async verify() {}
  });
  const first = post(app, '/smtp/api/v1/emails/send', 'parallel', mail).then(response => response);
  for (let i = 0; i < 200 && calls === 0; i++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(calls, 1);
  await post(app, '/smtp/api/v1/emails/send', 'parallel', mail).expect(409);
  release();
  assert.equal((await first).status, 202);
  assert.equal(calls, 1);
  store.close();
});

test('rate limit is enforced and survives no retry loophole', async () => {
  const { app, store } = setup({ SMTP_RATE_MAX: '2' });
  await request(app).get('/smtp/api/v1/status').set('Authorization', `Bearer ${token}`).expect(200);
  await request(app).get('/smtp/api/v1/status').set('Authorization', `Bearer ${token}`).expect(200);
  await request(app).get('/smtp/api/v1/status').set('Authorization', `Bearer ${token}`).expect(429);
  await request(app).get('/smtp/health').set('Authorization', `Bearer ${token}`).expect(200);
  store.close();
});

test('idempotency records persist and interrupted submissions become UNKNOWN after restart', () => {
  const dir = mkdtempSync(join(tmpdir(), 'smtp-test-'));
  try {
    const path = join(dir, 'mail.sqlite');
    let store = new Store(path);
    const reservation = store.reserve('key', 'digest');
    store.close();
    store = new Store(path);
    assert.equal(store.get(reservation.record.id).status, 'UNKNOWN');
    assert.equal(store.reserve('key', 'digest').created, false);
    store.close();
  } finally { rmSync(dir, { recursive: true }); }
});
