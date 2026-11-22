'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { randomUUID } = require('node:crypto');
const jwt = require('jsonwebtoken');
const { createAiChatRouter } = require('../src/ai/ai-chat.routes');
const { createDeepSeekTransport } = require('../src/ai/deepseek.transport');
const { createApp } = require('../src/app');

test('assistant routes are disabled by default and require authentication when enabled', async () => {
  const original = process.env.V2_AI_ASSISTANT_EXPERIMENTAL;
  const companyId = randomUUID();
  const secret = 'synthetic-test-secret-with-enough-length';
  const token = jwt.sign({ sub: randomUUID(), role: 'customer', companyId, tokenVersion: 0 }, secret,
    { algorithm: 'HS256', issuer: 'fast-price-v2', audience: 'fast-price-v2' });
  const database = { query: async (sql) => ({ rows: sql.includes('FROM app_users AS user_account')
    ? [{ role: 'customer', companyId, tokenVersion: 0, companyStatus: 'active' }]
    : [{ companyId, enabled: false }] }) };
  const create = () => createApp({ database, demoMode: false, productionRegistry: null, jwtSecret: secret }).listen(0);
  let server;
  try {
    delete process.env.V2_AI_ASSISTANT_EXPERIMENTAL;
    server = create();
    const url = () => `http://127.0.0.1:${server.address().port}/api/v2/customer/assistant/quota`;
    const health = () => fetch(`http://127.0.0.1:${server.address().port}/api/v2/health`).then((response) => response.json());
    assert.equal((await health()).features.aiAssistant, false);
    assert.equal((await fetch(url(), { headers: { authorization: `Bearer ${token}` } })).status, 404);
    await new Promise((resolve) => server.close(resolve));
    process.env.V2_AI_ASSISTANT_EXPERIMENTAL = 'true';
    server = create();
    assert.equal((await health()).features.aiAssistant, true);
    assert.equal((await fetch(url())).status, 401);
    assert.equal((await fetch(url(), { headers: { authorization: `Bearer ${token}` } })).status, 200);
  } finally {
    if (server?.listening) await new Promise((resolve) => server.close(resolve));
    if (original === undefined) delete process.env.V2_AI_ASSISTANT_EXPERIMENTAL;
    else process.env.V2_AI_ASSISTANT_EXPERIMENTAL = original;
  }
});

test('customer chat derives the tenant and streams accepted, delta and completion events', async () => {
  const companyId = randomUUID();
  const userId = randomUUID();
  let preparedScope;
  const app = express();
  app.use(express.json());
  app.use('/assistant', createAiChatRouter({
    mode: 'customer',
    authenticate: (req, res, next) => { req.auth = { sub: userId, companyId }; next(); },
    authorize: (req, res, next) => next(),
    service: {
      prepare: async (scope) => { preparedScope = scope; return { reservation: { id: randomUUID() } }; },
      generate: async (prepared, { onDelta }) => { onDelta('Hola'); return { status: 'completed' }; },
    },
  }));
  const server = app.listen(0);
  const url = `http://127.0.0.1:${server.address().port}/assistant/conversations/${randomUUID()}/messages`;
  try {
    const options = { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': 'test-request-key' },
      body: JSON.stringify({ message: 'Hola', context: { view: 'overview' } }) };
    const response = await fetch(url, options);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /text\/event-stream/);
    const events = (await response.text()).trim().split('\n\n').map((line) => JSON.parse(line.slice(6)));
    assert.deepEqual(events.map((event) => event.type), ['accepted', 'delta', 'completed']);
    assert.equal(preparedScope.companyId, companyId);
    const forbidden = await fetch(url, { ...options, body: JSON.stringify({ companyId: randomUUID() }) });
    assert.equal(forbidden.status, 403);
  } finally { await new Promise((resolve) => server.close(resolve)); }
});

test('company support requires an administrator, uses the selected company, and audits access', async () => {
  const companyId = randomUUID();
  const actorId = randomUUID();
  const audit = [];
  let scope;
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => { req.correlationId = 'support-test'; next(); });
  app.use('/companies/:companyId/assistant', createAiChatRouter({
    mode: 'support',
    authenticate: (req, res, next) => { req.auth = { sub: actorId, role: req.get('authorization') }; next(); },
    authorize: (req, res, next) => req.auth.role === 'admin' ? next() : res.sendStatus(403),
    database: { query: async (sql, params) => {
      if (sql.includes('FROM companies')) return { rowCount: params[0] === companyId ? 1 : 0 };
      audit.push(params);
      return { rowCount: 1 };
    } },
    service: {
      prepare: async (args) => { scope = args; return { reservation: { id: randomUUID() } }; },
      generate: async () => ({ status: 'completed' })
    }
  }));
  const server = app.listen(0);
  try {
    const url = `http://127.0.0.1:${server.address().port}/companies/${companyId}/assistant/conversations/${randomUUID()}/messages`;
    const request = (role) => fetch(url, { method: 'POST', headers: { authorization: role, 'content-type': 'application/json' }, body: '{}' });
    assert.equal((await request('customer')).status, 403);
    assert.equal(audit.length, 0);
    assert.equal((await request('admin')).status, 200);
    assert.equal(scope.companyId, companyId);
    assert.equal(scope.userId, actorId);
    assert.equal(scope.mode, 'support');
    assert.equal(audit.length, 1);
    assert.equal(audit[0][1], actorId);
    assert.equal(audit[0][2], companyId);
  } finally { await new Promise((resolve) => server.close(resolve)); }
});

test('transport parses fragmented SSE tool calls and validates reported usage', async () => {
  const chunks = [
    { id: 'synthetic', choices: [{ delta: { tool_calls: [{ index: 0, id: 'call-1', function: { name: 'application_', arguments: '{' } }] } }] },
    { choices: [{ delta: { tool_calls: [{ index: 0, function: { name: 'help', arguments: '}' } }] }, finish_reason: 'tool_calls' }] },
    { choices: [], usage: { prompt_tokens: 20, prompt_cache_hit_tokens: 5, completion_tokens: 3 } },
  ];
  const wire = `${chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join('')}data: [DONE]\n\n`;
  const encoder = new TextEncoder();
  const transport = createDeepSeekTransport({ fetcher: async () => ({ ok: true, body: new ReadableStream({
    start(controller) { controller.enqueue(encoder.encode(wire.slice(0, 27))); controller.enqueue(encoder.encode(wire.slice(27))); controller.close(); },
  }) }) });
  const result = await transport.complete({ apiKey: 'synthetic', model: 'deepseek-flash', timeoutMs: 2000, maxTokens: 50, messages: [], tools: [] });
  assert.equal(result.toolCalls[0].function.name, 'application_help');
  assert.equal(result.toolCalls[0].function.arguments, '{}');
  assert.deepEqual(result.usage, { promptTokens: 20, cachedPromptTokens: 5, completionTokens: 3 });
});

test('transport does not report truncated or interrupted DeepSeek responses as successful', async () => {
  for (const reason of ['length', 'content_filter', 'aborted', 'insufficient_system_resource']) {
    const chunk = { choices: [{ delta: { content: 'partial' }, finish_reason: reason }],
      usage: { prompt_tokens: 10, prompt_cache_hit_tokens: 0, completion_tokens: 2 } };
    const wire = `data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`;
    const transport = createDeepSeekTransport({ fetcher: async () => ({ ok: true, body: new ReadableStream({
      start(controller) { controller.enqueue(new TextEncoder().encode(wire)); controller.close(); },
    }) }) });
    await assert.rejects(transport.complete({ apiKey: 'synthetic', model: 'deepseek-flash', timeoutMs: 2000, maxTokens: 50, messages: [], tools: [] }),
      { code: 'AI_PROVIDER_INCOMPLETE_RESPONSE' });
  }
});

test('stream errors warn when accepted provider usage requires reconciliation', async () => {
  const app = express();
  app.use(express.json());
  app.use('/assistant', createAiChatRouter({
    mode: 'customer',
    authenticate: (req, res, next) => { req.auth = { sub: randomUUID(), companyId: randomUUID() }; next(); },
    authorize: (req, res, next) => next(),
    service: {
      prepare: async () => ({ reservation: { id: randomUUID(), replayed: false } }),
      generate: async () => { throw new Error('simulated provider failure'); },
    },
  }));
  const server = app.listen(0);
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/assistant/conversations/${randomUUID()}/messages`,
      { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    const events = (await response.text()).trim().split('\n\n').map((line) => JSON.parse(line.slice(6)));
    assert.equal(events.at(-1).type, 'error');
    assert.equal(events.at(-1).requiresReconciliation, true);
    assert.equal(events.at(-1).requestStatus, 'unconfirmed');
  } finally { await new Promise((resolve) => server.close(resolve)); }
});
