'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, randomBytes } = require('node:crypto');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');
const express = require('express');
const { createAiAdminService } = require('../src/ai/ai-admin.service');
const { createAiAdminRouter } = require('../src/ai/ai-admin.routes');
const { createAiQuotaService } = require('../src/ai/ai-quota.service');
const { createAiChatService } = require('../src/ai/ai-chat.service');
const { costMicros } = require('../src/ai/money');
const { encryptSecret, decryptSecret } = require('../src/security/secret-box');
const { messageAad } = require('../src/ai/message-secret');
const { createAiTools } = require('../src/ai/ai-tools');

const databaseUrl = process.env.V2_TEST_DATABASE_URL;
const dbDirectory = path.resolve(__dirname, '../../../infrastructure/db');

test('AI administration requires authentication and platform admin', async () => {
  const app = express();
  app.use(express.json());
  app.use('/ai', createAiAdminRouter({
    service: { provider: async () => ({ configured: true }) },
    authenticate: (req, res, next) => {
      if (!req.get('authorization')) return res.sendStatus(401);
      req.auth = { sub: 'test', role: req.get('authorization') };
      next();
    },
    authorizeAdmin: (req, res, next) => req.auth.role === 'admin' ? next() : res.sendStatus(403),
  }));
  const server = app.listen(0);
  const url = `http://127.0.0.1:${server.address().port}/ai/provider`;
  try {
    assert.equal((await fetch(url)).status, 401);
    assert.equal((await fetch(url, { headers: { authorization: 'customer' } })).status, 403);
    assert.deepEqual(await (await fetch(url, { headers: { authorization: 'admin' } })).json(), { configured: true });
  } finally { await new Promise((resolve) => server.close(resolve)); }
});

test('AI provider and company settings use encrypted secrets and audited transactional quota', { skip: databaseUrl ? false : 'V2_TEST_DATABASE_URL not set' }, async (t) => {
  const schema = `ai_test_${randomBytes(6).toString('hex')}`;
  const admin = new Pool({ connectionString: databaseUrl });
  await admin.query(`CREATE SCHEMA ${schema}`);
  const database = new Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}` });
  t.after(async () => {
    await database.end();
    await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    await admin.end();
  });
  await database.query(readFileSync(path.join(dbDirectory, 'fast-price-v2.schema.sql'), 'utf8'));
  const migration = readFileSync(path.join(dbDirectory, 'migrations', '020_ai_assistant.sql'), 'utf8');
  await database.query(migration);
  await database.query(migration);
  const actorId = randomUUID();
  const companyId = randomUUID();
  await database.query("INSERT INTO app_users (id,email,password_hash,display_name,role) VALUES ($1,'admin@example.test','hash','Admin','platform_admin')", [actorId]);
  await database.query("INSERT INTO companies (id,code,name) VALUES ($1,'TEST','Test company')", [companyId]);
  const otherCompanyId = randomUUID();
  const providerId = randomUUID();
  const connectionId = randomUUID();
  const operationId = randomUUID();
  await database.query("INSERT INTO companies (id,code,name) VALUES ($1,'OTHER','Other company')", [otherCompanyId]);
  await database.query(`INSERT INTO esl_providers (id,code,display_name,adapter_key,adapter_version,config_schema,secret_schema,capabilities)
    VALUES ($1,'test','Test','test','1','{}','{}','{}')`, [providerId]);
  await database.query(`INSERT INTO esl_connections (id,company_id,provider_id,name,status,config)
    VALUES ($1,$2,$3,'Test','active','{}')`, [connectionId, companyId, providerId]);
  await database.query(`INSERT INTO esl_operation_logs (id,company_id,connection_id,operation_type,resource_type,local_id,
    correlation_id,status,normalized_code,message,redacted_payload,started_at)
    VALUES ($1,$2,$3,'bind','label',$4,'correlation-test','failed','PROVIDER_ERROR','private-detail','{"secret":"never-send"}',NOW())`,
  [operationId, companyId, connectionId, randomUUID()]);
  const tools = createAiTools({ database, getProductSync: () => ({ status: async ({ companyId: scope }) => ({ total: scope === companyId ? 2 : 0, failed: 1 }) }),
    getOperationalHealth: () => ({ snapshot: async () => ({ status: 'degraded', alerts: [{ code: 'WORKER_MISSING' }] }) }) });
  const operation = await tools.execute({ companyId, mode: 'support', name: 'lookup_operation', args: { operationId } });
  assert.equal(operation.operations[0].normalizedCode, 'PROVIDER_ERROR');
  assert.equal(JSON.stringify(operation).includes('private-detail'), false);
  assert.equal(JSON.stringify(operation).includes('never-send'), false);
  assert.deepEqual((await tools.execute({ companyId: otherCompanyId, mode: 'support', name: 'lookup_operation', args: { operationId } })).operations, []);
  assert.equal((await tools.execute({ companyId, mode: 'support', name: 'lookup_operation', args: { correlationId: 'correlation-test' } })).operations[0].id, operationId);
  await assert.rejects(tools.execute({ companyId, mode: 'customer', name: 'lookup_operation', args: { operationId } }), { code: 'AI_TOOL_NOT_ALLOWED' });
  assert.equal((await tools.execute({ companyId, mode: 'customer', name: 'sync_status', args: {} })).total, 2);
  assert.equal((await tools.execute({ companyId: null, mode: 'platform', name: 'platform_health', args: {} })).status, 'degraded');
  await assert.rejects(tools.execute({ companyId, mode: 'customer', name: 'platform_health', args: {} }), { code: 'AI_TOOL_NOT_ALLOWED' });
  const unavailable = createAiTools({ database });
  assert.equal((await unavailable.execute({ companyId, mode: 'customer', name: 'sync_status', args: {} })).available, false);
  assert.equal((await unavailable.execute({ companyId: null, mode: 'platform', name: 'platform_health', args: {} })).available, false);
  const environment = { V2_SECRET_ENCRYPTION_KEY: randomBytes(32).toString('base64') };
  let providerTests = 0;
  const service = createAiAdminService({ database, environment, transport: { complete: async ({ messages, tools }) => {
    providerTests += 1;
    assert.deepEqual(messages, [{ role: 'user', content: 'Reply OK.' }]);
    assert.deepEqual(tools, []);
    return { content: 'OK', toolCalls: [], usage: { promptTokens: 10, cachedPromptTokens: 0, completionTokens: 1 } };
  } } });
  assert.deepEqual(await service.provider(), { provider: 'deepseek', enabled: false, configured: false });
  const config = { enabled: true, model: 'deepseek-flash', maxOutputTokens: 512, timeoutMs: 2000 };
  await assert.rejects(service.saveProvider({ input: config, actorId, correlationId: 'test' }), { code: 'AI_KEY_REQUIRED' });
  const saved = await service.saveProvider({ input: { ...config, apiKey: 'synthetic-test-secret' }, actorId, correlationId: 'test' });
  assert.equal(saved.configured, true);
  assert.equal(JSON.stringify(saved).includes('synthetic-test-secret'), false);
  const stored = (await database.query('SELECT secret_ciphertext FROM ai_provider_configs')).rows[0].secret_ciphertext;
  assert.equal(stored.includes('synthetic-test-secret'), false);
  await service.saveProvider({ input: config, actorId, correlationId: 'test' });
  assert.equal((await database.query('SELECT secret_ciphertext FROM ai_provider_configs')).rows[0].secret_ciphertext, stored);
  await assert.rejects(service.testProvider({ actorId, correlationId: 'test' }), { code: 'AI_GLOBAL_NOT_ENABLED' });
  assert.equal(providerTests, 0);
  const input = { enabled: true, monthlyLimitMicros: '200', supportContact: 'Contact support' };
  await service.saveEntitlement({ companyId, actorId, correlationId: 'test', input });
  await service.saveBudget({ input: { enabled: true, monthlyLimitMicros: '200' }, actorId, correlationId: 'test' });
  const prices = { providerInputMicros: '1000000', providerCachedInputMicros: '500000', providerOutputMicros: '1000000',
    commercialInputMicros: '2000000', commercialCachedInputMicros: '1000000', commercialOutputMicros: '2000000' };
  await service.savePricing({ model: 'deepseek-flash', input: prices, actorId, correlationId: 'test' });
  const customerId = randomUUID();
  const conversationId = randomUUID();
  await database.query("INSERT INTO app_users (id,email,password_hash,display_name,role,company_id) VALUES ($1,'customer@example.test','hash','Customer','customer',$2)", [customerId, companyId]);
  await database.query("INSERT INTO ai_conversations (id,company_id,user_id,title) VALUES ($1,$2,$3,'Test')", [conversationId, companyId, customerId]);
  const quota = createAiQuotaService({ database });
  const makeRequest = (key) => {
    const requestId = randomUUID();
    return { requestId, companyId, userId: customerId, conversationId,
      idempotencyKey: key, requestHash: 'a'.repeat(64), model: 'deepseek-flash', maxPromptTokens: 50, maxCompletionTokens: 50,
      correlationId: 'test', messageCiphertext: encryptSecret('Test', messageAad(requestId, 'user'), environment) };
  };
  const first = makeRequest('request-first');
  const second = makeRequest('request-second');
  const concurrent = await Promise.allSettled([quota.reserve(first), quota.reserve(second)]);
  assert.equal(concurrent.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(concurrent.find((result) => result.status === 'rejected').reason.code, 'AI_QUOTA_EXCEEDED');
  const accepted = concurrent[0].status === 'fulfilled' ? first : second;
  assert.equal((await service.entitlement(companyId)).reservedMicros, '200');
  assert.equal((await service.budget()).reservedMicros, '100');
  await assert.rejects(service.saveEntitlement({ companyId, actorId, correlationId: 'test', input: { ...input, monthlyLimitMicros: '199' } }), { code: 'AI_LIMIT_BELOW_COMMITTED_USAGE' });
  const settlement = await quota.finish({ requestId: accepted.requestId, companyId, outcome: 'completed',
    promptTokens: 25, cachedPromptTokens: 0, completionTokens: 25,
    responseCiphertext: encryptSecret('Test response', messageAad(accepted.requestId, 'assistant'), environment) });
  assert.equal(settlement.providerMicros, '50');
  assert.equal(settlement.commercialMicros, '100');
  assert.equal((await service.entitlement(companyId)).spentMicros, '100');
  assert.equal((await service.budget()).spentMicros, '50');
  assert.equal((await quota.reserve(accepted)).replayed, true);
  const topup = { companyId, actorId, correlationId: 'test', input: { amountMicros: '100' }, idempotencyKey: 'topup-test-123' };
  assert.equal((await service.topup(topup)).replayed, false);
  assert.equal((await service.topup(topup)).replayed, true);
  assert.equal((await service.entitlement(companyId)).topupMicros, '100');
  await assert.rejects(service.topup({ ...topup, input: { amountMicros: '101' } }), { code: 'IDEMPOTENCY_CONFLICT' });
  const pending = makeRequest('request-unknown');
  await quota.reserve(pending);
  const recovery = { requestId: pending.requestId, actorId, reason: 'Writers stopped after crash',
    correlationId: 'test', quiescentConfirmed: true };
  await assert.rejects(quota.recoverReserved({ ...recovery, quiescentConfirmed: false }), { code: 'AI_INVALID_REQUEST' });
  const activeWriter = new Pool({ connectionString: databaseUrl, application_name: 'fast-price-v2' });
  await activeWriter.query('SELECT 1');
  await assert.rejects(quota.recoverReserved(recovery), { code: 'AI_RECOVERY_ACTIVE_SESSIONS' });
  await activeWriter.end();
  const recoveries = await Promise.allSettled([quota.recoverReserved(recovery), quota.recoverReserved(recovery)]);
  assert.equal(recoveries.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(recoveries.find((result) => result.status === 'rejected').reason.code, 'AI_REQUEST_NOT_PENDING');
  assert.equal((await database.query("SELECT COUNT(*)::int AS count FROM ai_admin_audit_log WHERE event_type = 'reserved_request_recovered'")).rows[0].count, 1);
  assert.equal((await service.entitlement(companyId)).reservedMicros, '200');
  assert.equal((await service.budget()).reservedMicros, '100');
  await assert.rejects(quota.reserve(makeRequest('request-blocked')), { code: 'AI_GLOBAL_QUOTA_EXCEEDED' });
  assert.equal((await service.uncertainRequests()).requests[0].id, pending.requestId);
  const reconciliation = { requestId: pending.requestId, actorId, correlationId: 'test',
    input: { promptTokens: 20, cachedPromptTokens: 10, completionTokens: 10, reason: 'Provider usage confirmed' } };
  await assert.rejects(service.reconcileRequest({ ...reconciliation, requestId: accepted.requestId }), { code: 'AI_REQUEST_NOT_RECONCILABLE' });
  await assert.rejects(service.reconcileRequest({ ...reconciliation, input: { ...reconciliation.input, cachedPromptTokens: 21 } }), { code: 'AI_INVALID_REQUEST' });
  const resolutions = await Promise.allSettled([service.reconcileRequest(reconciliation), service.reconcileRequest(reconciliation)]);
  assert.equal(resolutions.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(resolutions.find((result) => result.status === 'rejected').reason.code, 'AI_REQUEST_NOT_RECONCILABLE');
  assert.equal((await service.budget()).spentMicros, '75');
  assert.equal((await service.budget()).reservedMicros, '0');
  assert.equal((await service.entitlement(companyId)).spentMicros, '150');
  assert.equal((await service.entitlement(companyId)).reservedMicros, '0');
  assert.equal((await service.entitlement(companyId)).totalTokens, '80');
  assert.equal((await database.query("SELECT COUNT(*)::int AS count FROM ai_usage_ledger WHERE event_type = 'reconciliation'")).rows[0].count, 1);
  assert.equal((await database.query("SELECT COUNT(*)::int AS count FROM ai_admin_audit_log WHERE event_type = 'request_reconciled'")).rows[0].count, 1);
  assert.equal(costMicros(100, 50, 25, { input: '1000000', cachedInput: '500000', output: '1000000' }), 100n);
  assert.equal((await database.query("SELECT COUNT(*)::int AS count FROM ai_admin_audit_log WHERE event_type = 'entitlement_updated'")).rows[0].count, 1);
  assert.equal((await database.query("SELECT COUNT(*)::int AS count FROM ai_usage_ledger WHERE event_type = 'adjustment'")).rows[0].count, 1);
  await service.saveBudget({ input: { enabled: true, monthlyLimitMicros: '10000000' }, actorId, correlationId: 'test' });
  await service.saveEntitlement({ companyId, actorId, correlationId: 'test', input: { ...input, monthlyLimitMicros: '10000000' } });
  assert.equal((await service.testProvider({ actorId, correlationId: 'test' })).providerMicros, '11');
  assert.equal(providerTests, 1);
  assert.equal((await service.budget()).spentMicros, '86');
  assert.equal((await service.entitlement(companyId)).spentMicros, '150');
  const failingProvider = createAiAdminService({ database, environment, transport: { complete: async () => { throw new Error('simulated outage'); } },
    logger: { error() {} } });
  await assert.rejects(failingProvider.testProvider({ actorId, correlationId: 'test' }), { code: 'AI_PROVIDER_ERROR' });
  const unknownTest = (await service.uncertainRequests()).requests.find((request) => request.companyId === null && request.status === 'unknown');
  assert.ok(unknownTest);
  assert.ok(BigInt((await service.budget()).reservedMicros) > 0n);
  await service.reconcileRequest({ requestId: unknownTest.id, actorId, correlationId: 'test',
    input: { promptTokens: 0, cachedPromptTokens: 0, completionTokens: 0, reason: 'Provider confirms no charge' } });
  let calls = 0;
  const chat = createAiChatService({ database, environment, transport: { complete: async ({ onDelta }) => {
    calls += 1;
    if (calls === 1) return { content: '', toolCalls: [{ id: 'tool-1', type: 'function', function: { name: 'application_help', arguments: '{}' } }],
      usage: { promptTokens: 10, cachedPromptTokens: 2, completionTokens: 3 } };
    onDelta('Respuesta');
    return { content: 'Respuesta', toolCalls: [], usage: { promptTokens: 20, cachedPromptTokens: 5, completionTokens: 7 } };
  } } });
  const conversation = await chat.createConversation({ companyId, userId: customerId });
  const chatInput = { companyId, userId: customerId, conversationId: conversation.id, idempotencyKey: 'chat-test-key',
    correlationId: 'test', input: { message: 'Ayuda', context: { view: 'overview' } } };
  const prepared = await chat.prepare(chatInput);
  assert.equal(prepared.allowedTools.some((tool) => tool.function.name === 'lookup_operation'), false);
  assert.equal(prepared.allowedTools.some((tool) => tool.function.name === 'sync_status'), true);
  const answer = await chat.generate(prepared, { onDelta: () => {} });
  assert.equal(answer.status, 'completed');
  assert.equal(answer.promptTokens, 30);
  assert.equal(answer.cachedPromptTokens, 7);
  assert.equal(answer.completionTokens, 10);
  const history = await chat.conversation(chatInput);
  assert.deepEqual(history.messages.map((message) => message.content), ['Ayuda', 'Respuesta']);
  const replay = await chat.prepare(chatInput);
  assert.equal((await chat.generate(replay, { onDelta: () => {} })).replayed, true);
  assert.equal(calls, 2);
  let supportCalls = 0;
  const supportChat = createAiChatService({ database, environment, transport: { complete: async ({ messages }) => {
    supportCalls++;
    if (supportCalls === 1) return { content: '', toolCalls: [{ id: 'tool-operation', type: 'function',
      function: { name: 'lookup_operation', arguments: JSON.stringify({ operationId }) } }],
    usage: { promptTokens: 10, cachedPromptTokens: 0, completionTokens: 1 } };
    const toolResult = JSON.parse(messages.find((message) => message.role === 'tool').content);
    assert.equal(toolResult.operations[0].normalizedCode, 'PROVIDER_ERROR');
    assert.equal(JSON.stringify(toolResult).includes('private-detail'), false);
    return { content: 'La operación falló.', toolCalls: [],
      usage: { promptTokens: 10, cachedPromptTokens: 0, completionTokens: 2 } };
  } } });
  const supportConversation = await supportChat.createConversation({ companyId, userId: actorId });
  const supportPrepared = await supportChat.prepare({ companyId, userId: actorId, mode: 'support',
    conversationId: supportConversation.id, idempotencyKey: 'support-test-key', correlationId: 'test',
    input: { message: 'Revisa la operación', context: { view: 'overview' } } });
  assert.equal(supportPrepared.allowedTools.some((tool) => tool.function.name === 'lookup_operation'), true);
  await supportChat.generate(supportPrepared, { onDelta: () => {} });
  assert.equal((await database.query(`SELECT COUNT(*)::int AS count FROM ai_access_audit_log
    WHERE actor_user_id = $1 AND company_id = $2 AND event_type = 'tool_read' AND details->>'tool' = 'lookup_operation'`,
  [actorId, companyId])).rows[0].count, 1);
  const nextEnvironment = { V2_SECRET_ENCRYPTION_KEY: randomBytes(32).toString('base64'), V2_SECRET_ENCRYPTION_KEY_PREVIOUS: environment.V2_SECRET_ENCRYPTION_KEY };
  const rotated = createAiAdminService({ database, environment: nextEnvironment });
  assert.equal((await rotated.rotateSecrets()).rotated, 1);
  assert.equal((await rotated.rotateMessages()).rotated, 7);
  assert.equal((await rotated.rotateMessages()).rotated, 0);
  const rotatedSecret = (await database.query('SELECT secret_ciphertext FROM ai_provider_configs')).rows[0].secret_ciphertext;
  assert.equal(decryptSecret(rotatedSecret, 'ai-provider:deepseek', { V2_SECRET_ENCRYPTION_KEY: nextEnvironment.V2_SECRET_ENCRYPTION_KEY }), 'synthetic-test-secret');
  const rotatedChat = createAiChatService({ database, environment: { V2_SECRET_ENCRYPTION_KEY: nextEnvironment.V2_SECRET_ENCRYPTION_KEY } });
  assert.deepEqual((await rotatedChat.conversation(chatInput)).messages.map((message) => message.content), ['Ayuda', 'Respuesta']);
  let navigationCalls = 0;
  const navigationChat = createAiChatService({ database, environment: { V2_SECRET_ENCRYPTION_KEY: nextEnvironment.V2_SECRET_ENCRYPTION_KEY },
    transport: { complete: async ({ messages, tools }) => {
      navigationCalls++;
      const usage = { promptTokens: 10, cachedPromptTokens: 0, completionTokens: 1 };
      if (navigationCalls === 1) {
        assert.match(messages.find((message) => message.content?.includes('Pantalla actual:')).content, /Catálogo de productos/);
        const nav = tools.find((tool) => tool.function.name === 'propose_navigation');
        assert.deepEqual(nav.function.parameters.properties.view.enum, ['overview', 'products', 'labels', 'bindings']);
        const highlight = tools.find((tool) => tool.function.name === 'propose_highlight');
        assert.deepEqual(highlight.function.parameters.properties.target.enum, ['customerSearch']);
        return { content: '', toolCalls: [{ id: 'highlight', type: 'function',
          function: { name: 'propose_highlight', arguments: '{"target":"customerSearch"}' } }], usage };
      }
      assert.equal(JSON.parse(messages.find((message) => message.role === 'tool').content).status, 'pending_user_confirmation');
      return { content: 'Puedes abrir Etiquetas.', toolCalls: [], usage };
    } } });
  const navigationConversation = await navigationChat.createConversation({ companyId, userId: customerId });
  const navigationPrepared = await navigationChat.prepare({ companyId, userId: customerId, conversationId: navigationConversation.id,
    idempotencyKey: 'navigation-test-key', correlationId: 'test',
    input: { message: 'Mostrar búsqueda', context: { portal: 'customer', view: 'products',
      controls: [{ id: 'customerSearch', enabled: true }] } } });
  assert.equal((await navigationChat.generate(navigationPrepared, { onDelta() {} })).highlight, 'customerSearch');
  assert.equal((await navigationChat.conversation({ companyId, userId: customerId, conversationId: navigationConversation.id })).messages.at(-1).content, 'Puedes abrir Etiquetas.');
  const inFlight = await rotatedChat.prepare({ ...chatInput, idempotencyKey: 'chat-second-key' });
  await assert.rejects(rotatedChat.deleteConversation(chatInput), { code: 'AI_REQUEST_IN_PROGRESS' });
  await quota.markUnknown({ requestId: inFlight.reservation.id, companyId, code: 'AI_OUTCOME_UNKNOWN' });
  await assert.rejects(rotatedChat.deleteConversation({ ...chatInput, companyId: randomUUID() }), { code: 'AI_CONVERSATION_NOT_FOUND' });
  await rotatedChat.deleteConversation(chatInput);
  assert.equal((await database.query('SELECT COUNT(*)::int AS count FROM ai_messages WHERE conversation_id = $1', [conversation.id])).rows[0].count, 0);
  await assert.rejects(rotatedChat.conversation(chatInput), { code: 'AI_CONVERSATION_NOT_FOUND' });
  assert.equal((await database.query("SELECT COUNT(*)::int AS count FROM ai_access_audit_log WHERE event_type = 'conversation_deleted' AND conversation_id = $1", [conversation.id])).rows[0].count, 1);
  const longConversation = await rotatedChat.createConversation({ companyId, userId: customerId });
  const messages = Array.from({ length: 201 }, (_, index) => {
    const requestId = randomUUID();
    return { requestId, messageId: randomUUID(), index,
      ciphertext: encryptSecret(`message-${index}`, messageAad(requestId, 'user'), { V2_SECRET_ENCRYPTION_KEY: nextEnvironment.V2_SECRET_ENCRYPTION_KEY }) };
  });
  await database.query(`INSERT INTO ai_requests (id,company_id,user_id,conversation_id,idempotency_key,request_hash,status,
      period_start,reserved_provider_micros,reserved_commercial_micros,price_id,correlation_id)
    SELECT x."requestId"::uuid,$2::uuid,$3::uuid,$4::uuid,'history-' || x.index,'b','completed',
      date_trunc('month',NOW() AT TIME ZONE 'UTC')::date,0,0,(SELECT id FROM ai_model_prices WHERE active LIMIT 1),'test'
    FROM jsonb_to_recordset($1::jsonb) AS x("requestId" text,index integer)`, [JSON.stringify(messages), companyId, customerId, longConversation.id]);
  await database.query(`INSERT INTO ai_messages (id,company_id,user_id,conversation_id,request_id,role,content_ciphertext,created_at)
    SELECT x."messageId"::uuid,$2::uuid,$3::uuid,$4::uuid,x."requestId"::uuid,'user',x.ciphertext,NOW() + x.index * interval '1 second'
    FROM jsonb_to_recordset($1::jsonb) AS x("messageId" text,"requestId" text,index integer,ciphertext text)`,
  [JSON.stringify(messages), companyId, customerId, longConversation.id]);
  const recent = await rotatedChat.conversation({ companyId, userId: customerId, conversationId: longConversation.id });
  assert.equal(recent.messages.length, 200);
  assert.equal(recent.messages[0].content, 'message-1');
  assert.equal(recent.messages.at(-1).content, 'message-200');
});
