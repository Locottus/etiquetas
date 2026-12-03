'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { randomUUID, randomBytes } = require('node:crypto');
const jwt = require('jsonwebtoken');
const { createAiChatRouter } = require('../src/ai/ai-chat.routes');
const { createDeepSeekTransport } = require('../src/ai/deepseek.transport');
const { createApp } = require('../src/app');
const { createAiChatService, validateContext } = require('../src/ai/ai-chat.service');
const { createAiTools } = require('../src/ai/ai-tools');

test('assistant help describes the current multiproduct limitation without querying tenant data', async () => {
  const tools = createAiTools({ database: {} });
  const help = await tools.execute({ companyId: null, name: 'application_help', args: {} });
  assert.match(help.text, /combos multiproducto ZKONG todavía no están disponibles/);
  assert.match(help.text, /importación de una tienda con combos detectados se rechaza/);
});

test('screen context is restricted to the declared portal and customer mode', async () => {
  assert.deepEqual(validateContext({ portal: 'customer', view: 'products' }), { portal: 'customer', view: 'products' });
  assert.throws(() => validateContext({ portal: 'customer', view: 'users' }), { code: 'AI_INVALID_REQUEST' });
  assert.throws(() => validateContext({ portal: ['admin'], view: 'users' }), { code: 'AI_INVALID_REQUEST' });
  assert.throws(() => validateContext({ portal: 'admin', view: 'overview', html: '<input>' }), { code: 'AI_INVALID_REQUEST' });
  assert.throws(() => validateContext({ portal: 'customer', view: 'products', controls: [{ id: 'adminUserCreate', enabled: true }] }), { code: 'AI_INVALID_REQUEST' });
  assert.throws(() => validateContext({ portal: 'customer', view: 'products', controls: [{ id: 'customerSearch', enabled: true, value: 'private' }] }), { code: 'AI_INVALID_REQUEST' });
  assert.throws(() => validateContext({ portal: 'customer', view: 'products', controls: [{ id: 'customerSearch', enabled: true }, { id: 'customerSearch', enabled: false }] }), { code: 'AI_INVALID_REQUEST' });
  const service = createAiChatService({ database: {} });
  await assert.rejects(service.prepare({
    companyId: randomUUID(), userId: randomUUID(), conversationId: randomUUID(), mode: 'customer',
    input: { message: 'Help', context: { portal: 'admin', view: 'users' } },
  }), { code: 'AI_FORBIDDEN' });
});

test('navigation proposals are portal-limited and returned only after completion', async () => {
  const requestId = randomUUID();
  const userId = randomUUID();
  const conversationId = randomUUID();
  const environment = { V2_SECRET_ENCRYPTION_KEY: randomBytes(32).toString('base64') };
  const audits = [];
  const database = { query: async (sql, params) => {
    if (sql.includes('INSERT INTO ai_access_audit_log')) audits.push(JSON.parse(params[5]));
    if (sql.includes('FROM ai_requests r JOIN ai_model_prices')) return { rows: [{
      status: 'reserved', period: '2026-11-01', user_id: userId, conversation_id: conversationId,
      reserved_provider_micros: '100', reserved_commercial_micros: '0',
      provider_input_micros: '1', provider_cached_input_micros: '1', provider_output_micros: '1',
    }] };
    return { rows: [], rowCount: 1 };
  } };
  let destination = 'products';
  let calls = 0;
  const transport = { complete: async () => {
    calls++;
    const usage = { promptTokens: 10, cachedPromptTokens: 0, completionTokens: 1 };
    return calls % 2 === 1
      ? { content: '', toolCalls: [{ id: 'tool', function: { name: 'propose_navigation', arguments: JSON.stringify({ view: destination }) } }], usage }
      : { content: 'Puedes abrir productos.', toolCalls: [], usage };
  } };
  const service = createAiChatService({ database, environment, transport });
  const prepared = { reservation: { id: requestId }, config: { model: 'deepseek-flash', maxOutputTokens: 50, timeoutMs: 2000 },
    apiKey: 'test', messages: [], allowedTools: [{ function: { name: 'propose_navigation' } }],
    companyId: null, userId, conversationId, correlationId: 'test', mode: 'platform', portal: 'customer' };
  const answer = await service.generate(prepared, { onDelta() {} });
  assert.equal(answer.navigation, 'products');
  assert.deepEqual(audits, [{ tool: 'propose_navigation' }]);
  destination = 'users';
  await assert.rejects(service.generate({ ...prepared, messages: [] }, { onDelta() {} }), { code: 'AI_INVALID_TOOL_ARGUMENTS' });
  assert.equal(audits.length, 1);
  const invalidHighlight = createAiChatService({ database, environment, transport: { complete: async () => ({
    content: '', toolCalls: [{ id: 'tool', function: { name: 'propose_highlight', arguments: '{"target":"adminUserCreate"}' } }],
    usage: { promptTokens: 10, cachedPromptTokens: 0, completionTokens: 1 },
  }) } });
  await assert.rejects(invalidHighlight.generate({ ...prepared, messages: [],
    allowedTools: [{ function: { name: 'propose_highlight' } }], controls: [{ id: 'customerSearch', enabled: true }] },
  { onDelta() {} }), { code: 'AI_INVALID_TOOL_ARGUMENTS' });
  assert.equal(audits.length, 1);
});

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
