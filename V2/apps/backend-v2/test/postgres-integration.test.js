'use strict';

// Real PostgreSQL integration tests. Skipped unless V2_TEST_DATABASE_URL is set. Each run creates and
// drops its own schema, so it is safe against a shared development database (never point it at production).
const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { Pool } = require('pg');

const { createSecretStore } = require('../src/adapters/connection-secrets');
const { createPrismaClient } = require('../src/db/prisma');
const { createSimulatorBindingService } = require('../src/demo/simulator-bindings');
const { createReconciliationService } = require('../src/production/reconciliation.service');
const { createOutboxWorker } = require('../src/production/outbox.worker');

const url = process.env.V2_TEST_DATABASE_URL;
const dbDir = path.join(__dirname, '..', '..', '..', 'infrastructure', 'db');
const read = (...parts) => fs.readFileSync(path.join(dbDir, ...parts), 'utf8');

test('PostgreSQL integration', { skip: url ? false : 'V2_TEST_DATABASE_URL not set' }, async (t) => {
  const schema = `itest_${randomBytes(6).toString('hex')}`;
  const admin = new Pool({ connectionString: url, max: 1 });
  await admin.query(`CREATE SCHEMA ${schema}`);
  const pool = new Pool({ connectionString: url, options: `-c search_path=${schema}`, max: 8 });
  const prisma = createPrismaClient({ database: pool, schema });
  t.after(async () => {
    await prisma.$disconnect();
    await pool.end();
    await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    await admin.end();
  });

  await pool.query(read('fast-price-v2.schema.sql'));
  for (const file of fs.readdirSync(path.join(dbDir, 'migrations')).sort()) {
    if (file !== '003_add_v2_authentication.sql') await pool.query(read('migrations', file));
  }
  await pool.query(read('seeds', '001_zkong_provider.sql'));

  const companyId = randomUUID();
  const storeId = randomUUID();
  const connectionId = randomUUID();
  const env = { V2_SECRET_ENCRYPTION_KEY: randomBytes(32).toString('base64') };

  await pool.query("INSERT INTO companies (id, code, name) VALUES ($1, 'IT', 'Integration')", [companyId]);
  await pool.query("INSERT INTO stores (id, company_id, code, name) VALUES ($1, $2, 'S1', 'Store')", [storeId, companyId]);
  const provider = (await pool.query("SELECT id FROM esl_providers WHERE code = 'zkong'")).rows[0];
  await pool.query(
    "INSERT INTO esl_connections (id, company_id, provider_id, name, status, config) VALUES ($1, $2, $3, 'live', 'active', '{\"account\":\"a\"}')",
    [connectionId, companyId, provider.id]
  );
  await pool.query(
    "INSERT INTO esl_store_mappings (id, company_id, connection_id, store_id, external_id) VALUES ($1, $2, $3, $4, '555')",
    [randomUUID(), companyId, connectionId, storeId]
  );

  async function addProduct(code) {
    const id = randomUUID();
    await pool.query("INSERT INTO products (id, company_id, store_id, sku, gtin, title, price) VALUES ($1, $2, $3, $4, $4, $4, 5)", [id, companyId, storeId, code]);
    return id;
  }
  async function addLabel(code) {
    const id = randomUUID();
    await pool.query("INSERT INTO labels (id, company_id, connection_id, store_id, display_code, status) VALUES ($1, $2, $3, $4, $5, 'available')", [id, companyId, connectionId, storeId, code]);
    return id;
  }

  // Provider double that behaves like the real adapter contract, with a mutable remote inventory.
  const remote = new Map();
  let failNext = null;
  const adapter = {
    adapterKey: 'zkong', simulated: false,
    capabilities: { authentication: true, preflight: true, products: true, bindings: true, unbinding: true, accessPoints: true, templates: true, media: true },
    externalProductId: (product) => product.gtin || product.sku || product.id,
    publishProduct: async ({ product }) => ({ externalId: product.gtin }),
    bindLabel: async ({ label, product }) => {
      if (failNext === 'bind-lost') { failNext = null; throw Object.assign(new Error('timeout'), { code: 'ZKONG_TIMEOUT' }); }
      if (failNext === 'bind-applied') { failNext = null; remote.set(label.displayCode, product.gtin); throw Object.assign(new Error('timeout'), { code: 'ZKONG_TIMEOUT' }); }
      remote.set(label.displayCode, product.gtin);
      return { status: 'bound', externalOperationId: 'op' };
    },
    unbindLabel: async ({ label }) => {
      if (failNext === 'unbind-applied') { failNext = null; remote.delete(label.displayCode); throw Object.assign(new Error('timeout'), { code: 'ZKONG_TIMEOUT' }); }
      remote.delete(label.displayCode);
      return { status: 'unbound', externalOperationId: 'op' };
    },
    listLabels: async () => [...remote].map(([displayCode, productExternalId]) => ({ displayCode, productExternalId })),
  };
  const registry = { list: () => [adapter], resolve: () => adapter };
  const bindings = createSimulatorBindingService({ database: pool, registry, mode: 'production' });
  const reconciliation = createReconciliationService({ database: pool, registry, graceMs: 0, logger: { error() {} } });
  const labelStatus = async (id) => (await pool.query('SELECT status FROM labels WHERE id = $1', [id])).rows[0].status;
  const bindingStatus = async (id) => (await pool.query('SELECT status FROM product_label_bindings WHERE id = $1', [id])).rows[0].status;

  await t.test('the multiprovider migration upgrades the old mapping constraint and is repeatable', async () => {
    await pool.query('ALTER TABLE esl_resource_mappings ADD CONSTRAINT old_mapping_scope UNIQUE(connection_id, resource_type, local_id)');
    await pool.query(read('migrations', '011_multiprovider_product_sync.sql'));
    await pool.query(read('migrations', '011_multiprovider_product_sync.sql'));
    assert.equal((await pool.query("SELECT 1 FROM pg_constraint WHERE conrelid = 'esl_resource_mappings'::regclass AND conname = 'old_mapping_scope'")).rowCount, 0);
  });

  await t.test('runtime readiness rejects a missing migration even when PostgreSQL accepts queries', async () => {
    const { assertRuntimeSchema } = require('../src/db/schema-health');
    await assertRuntimeSchema(pool);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DROP TABLE esl_email_jobs');
      await assert.rejects(assertRuntimeSchema(client), { code: 'DATABASE_SCHEMA_OUTDATED' });
    } finally { await client.query('ROLLBACK'); client.release(); }
    await assertRuntimeSchema(pool);
  });

  await t.test('product synchronization persists independent targets, retries failures and uses the latest price', async () => {
    const { createProductSyncService } = require('../src/production/product-sync.service');
    const second = randomUUID();
    const secondProvider = randomUUID();
    await pool.query(`INSERT INTO esl_providers (id, code, display_name, adapter_key, adapter_version, config_schema, capabilities)
      VALUES ($1, 'integration-b', 'Provider B test double', 'vendor-b', 'test', '{}', '{"products":true}')`, [secondProvider]);
    await pool.query("INSERT INTO esl_connections (id, company_id, provider_id, name, status) VALUES ($1, $2, $3, 'second', 'active')", [second, companyId, secondProvider]);
    await pool.query("INSERT INTO esl_store_mappings (id, company_id, connection_id, store_id, external_id) VALUES ($1, $2, $3, $4, '777')", [randomUUID(), companyId, second, storeId]);
    const productId = await addProduct('MULTI');
    const calls = [];
    const refreshCalls = [];
    const labelIds = [randomUUID(), randomUUID()];
    for (const [index, account] of [connectionId, second].entries()) {
      await pool.query("INSERT INTO labels (id, company_id, connection_id, store_id, display_code, status) VALUES ($1,$2,$3,$4,'SHARED-CODE','bound')", [labelIds[index], companyId, account, storeId]);
      await pool.query(`INSERT INTO product_label_bindings (id, company_id, connection_id, label_id, product_id, status, metadata)
        VALUES ($1,$2,$3,$4,$5,'active',$6)`, [randomUUID(), companyId, account, labelIds[index], productId,
        JSON.stringify({ externalStoreId: index ? '777' : '555', externalLabelId: index ? 'opaque-b-label' : 'SHARED-CODE' })]);
    }
    let offline = true;
    const sync = createProductSyncService({ database: pool, logger: { error() {} }, registry: { list: () => ['zkong', 'vendor-b'].map((adapterKey) => ({
      ...adapter, adapterKey, productPublicationIdempotent: true,
      publishProduct: async ({ connection, product, externalStoreId }) => {
        calls.push([connection.id, externalStoreId, product.price, adapterKey]);
        if (connection.id === second && offline) throw Object.assign(new Error('offline'), { code: 'OFFLINE' });
        return { externalId: product.gtin };
      },
      refreshLabels: async ({ connection, externalStoreId, labels }) => {
        refreshCalls.push([connection.id, externalStoreId, labels.map((label) => label.displayCode)]);
        return { refreshed: labels.length };
      },
    })) } });
    const saved = await sync.updatePrice({ companyId, productId, price: 12, correlationId: 'multi' });
    assert.equal(saved.queued, 2);
    while (await sync.processBatch());
    const first = await sync.status({ companyId });
    assert.deepEqual([first.synced, first.pending], [1, 1]);
    assert.deepEqual(new Set(calls.map((call) => call[1])), new Set(['555', '777']));
    offline = false;
    await sync.updatePrice({ companyId, productId, price: 14, correlationId: 'latest' });
    while (await sync.processBatch());
    assert.equal((await sync.status({ companyId })).synced, 2);
    assert.deepEqual(new Set(calls.map((call) => call[3])), new Set(['zkong', 'vendor-b']));
    assert.ok(refreshCalls.some(([account, store, codes]) => account === second && store === '777' && codes.join() === 'opaque-b-label'));
    assert.ok(refreshCalls.filter(([account]) => account === connectionId).every(([, store, codes]) => store === '555' && codes.join() === 'SHARED-CODE'));
    const imported = await sync.importProductsFile({ companyId, storeId, buffer: Buffer.from('gtin,title,price\nMULTI,Updated,17\n'), commit: true, sync: true });
    assert.equal(imported.providerSync.queued, 2);
    while (await sync.processBatch());
    assert.ok(calls.slice(-2).every((call) => call[2] === 17));
    const mappings = await pool.query("SELECT external_store_id FROM esl_resource_mappings WHERE local_id = $1 AND resource_type = 'product'", [productId]);
    assert.equal(mappings.rowCount, 2);
    const extraStore = randomUUID();
    await pool.query("INSERT INTO stores (id, company_id, code, name) VALUES ($1,$2,'EXTRA-MULTI','Extra')", [extraStore, companyId]);
    await pool.query("INSERT INTO esl_store_mappings (id, company_id, connection_id, store_id, external_id) VALUES ($1,$2,$3,$4,'556')", [randomUUID(), companyId, connectionId, extraStore]);
    await pool.query('UPDATE products SET store_id = NULL WHERE id = $1', [productId]);
    assert.equal((await sync.updatePrice({ companyId, productId, price: 18 })).queued, 3);
    while (await sync.processBatch());
    assert.equal((await pool.query("SELECT 1 FROM esl_resource_mappings WHERE local_id = $1 AND resource_type = 'product'", [productId])).rowCount, 3);
    assert.equal((await sync.enqueue({ companyId, boundOnly: true })).queued, 2);
    while (await sync.processBatch());
    await pool.query('DELETE FROM product_label_bindings WHERE product_id = $1', [productId]);
    await pool.query('DELETE FROM labels WHERE id = ANY($1::uuid[])', [labelIds]);
    await pool.query("UPDATE esl_connections SET status = 'disabled' WHERE id = $1", [second]);
    await sync.enqueue({ companyId, productIds: [productId] });
    while (await sync.processBatch());
    assert.equal((await sync.status({ companyId })).pending, 1);
    await pool.query('DELETE FROM esl_product_sync_jobs WHERE product_id = $1', [productId]);
    await pool.query('DELETE FROM esl_resource_mappings WHERE local_id = $1', [productId]);
    await pool.query('DELETE FROM esl_store_mappings WHERE connection_id = $1', [second]);
    assert.ok((await pool.query('SELECT 1 FROM esl_connection_audit_logs WHERE connection_id = $1', [second])).rowCount > 0);
    await pool.query('DELETE FROM esl_connection_audit_logs WHERE connection_id = $1', [second]);
    await pool.query('DELETE FROM esl_connections WHERE id = $1', [second]);
    await pool.query('DELETE FROM esl_providers WHERE id = $1', [secondProvider]);
    await pool.query('DELETE FROM esl_store_mappings WHERE store_id = $1', [extraStore]);
    await pool.query('DELETE FROM stores WHERE id = $1', [extraStore]);
  });

  await t.test('bind and unbind persist state transactionally', async () => {
    const [productId, labelId] = [await addProduct('P1'), await addLabel('L1')];
    const bound = await bindings.bind({ companyId, productId, labelId, idempotencyKey: 'bind-key-1', correlationId: 'c' });
    assert.equal(bound.status, 'succeeded');
    assert.equal(await labelStatus(labelId), 'bound');
    const replay = await bindings.bind({ companyId, productId, labelId, idempotencyKey: 'bind-key-1', correlationId: 'c' });
    assert.equal(replay.replayed, true);
    const unbound = await bindings.unbind({ companyId, bindingId: bound.bindingId, idempotencyKey: 'unbind-key-1', correlationId: 'c' });
    assert.equal(unbound.status, 'unbound');
    assert.equal(await labelStatus(labelId), 'available');
  });

  await t.test('database guards prevent forged routes, account replacement and remapping occupied stores', async () => {
    const productId = await addProduct('DB-GUARD');
    const labelId = await addLabel('DB-GUARD-LABEL');
    const bound = await bindings.bind({ companyId, productId, labelId, idempotencyKey: 'database-guard', correlationId: 'guard' });
    assert.equal(bound.status, 'succeeded');
    const alternative = randomUUID();
    await pool.query("INSERT INTO esl_connections (id,company_id,provider_id,name,status) VALUES ($1,$2,$3,'alternative','active')", [alternative, companyId, provider.id]);
    await assert.rejects(pool.query('UPDATE labels SET connection_id = $1 WHERE id = $2', [alternative, labelId]), { code: '23514' });
    await assert.rejects(pool.query('UPDATE product_label_bindings SET connection_id = $1 WHERE id = $2', [alternative, bound.bindingId]), { code: '23514' });
    await assert.rejects(pool.query("UPDATE esl_connections SET config = config || '{\"account\":\"other-account\"}' WHERE id = $1", [connectionId]), { code: '23514' });
    await pool.query("UPDATE esl_connections SET config = config || '{\"requestTimeoutMs\":30000}' WHERE id = $1", [connectionId]);
    await assert.rejects(pool.query("UPDATE esl_store_mappings SET external_id = 'wrong-store' WHERE connection_id = $1 AND store_id = $2", [connectionId, storeId]), { code: '23514' });
    await pool.query('DELETE FROM esl_connections WHERE id = $1', [alternative]);
  });

  await t.test('email queue encrypts content, deduplicates sends and never replays unknown outcomes', async () => {
    const { createEmailService } = require('../src/email/email.service');
    const actor = randomUUID();
    await pool.query(`INSERT INTO app_users (id,email,password_hash,display_name,role)
      VALUES ($1,$2,'test-only-hash','Email test','platform_admin')`, [actor, `${actor}@example.com`]);
    let outcome = 'accepted';
    const calls = [];
    const service = createEmailService({ database: pool, environment: { ...env, V2_EMAIL_ENABLED: 'true', V2_SENDGRID_API_KEY: 'SG.test-only', V2_EMAIL_FROM: 'verified@example.com' },
      logger: { error() {} }, transport: { send: async (message) => {
        calls.push(message);
        if (outcome === 'timeout') throw new Error('timeout');
        if (outcome === 'throttled') throw Object.assign(new Error('throttled'), { code: 429 });
        return [{ statusCode: 202, headers: { 'x-message-id': 'test-accepted' } }];
      } },
    });
    const input = { companyId, to: 'recipient@example.com', subject: 'V2', text: 'private-email-test-content' };
    const args = { input, requestedBy: actor, idempotencyKey: 'email-first-key', correlationId: 'email-test' };
    const first = await service.enqueue(args);
    assert.equal((await service.enqueue(args)).id, first.id);
    await assert.rejects(service.enqueue({ ...args, input: { ...input, subject: 'Changed' } }), { code: 'EMAIL_IDEMPOTENCY_CONFLICT' });
    const stored = (await pool.query('SELECT payload_ciphertext FROM esl_email_jobs WHERE id = $1', [first.id])).rows[0];
    assert.equal(stored.payload_ciphertext.includes('private-email-test-content'), false);
    await service.processBatch();
    assert.equal((await service.status(first.id)).status, 'accepted');
    assert.equal((await pool.query('SELECT payload_ciphertext FROM esl_email_jobs WHERE id = $1', [first.id])).rows[0].payload_ciphertext, null);
    assert.equal(calls.length, 1);
    assert.equal((await service.enqueue(args)).status, 'accepted');
    await service.processBatch();
    assert.equal(calls.length, 1);
    outcome = 'timeout';
    const unknown = await service.enqueue({ ...args, idempotencyKey: 'email-unknown-key' });
    await service.processBatch();
    assert.equal((await service.status(unknown.id)).status, 'unknown');
    await assert.rejects(service.retry(unknown.id), { code: 'EMAIL_NOT_RETRYABLE' });
    await service.processBatch();
    assert.equal(calls.length, 2);
    outcome = 'throttled';
    const throttled = await service.enqueue({ ...args, idempotencyKey: 'email-throttled-key' });
    await service.processBatch();
    assert.equal((await service.status(throttled.id)).status, 'queued');
    await pool.query('UPDATE esl_email_jobs SET next_attempt_at = NOW() WHERE id = $1', [throttled.id]);
    outcome = 'accepted';
    await service.processBatch();
    assert.equal((await service.status(throttled.id)).status, 'accepted');
    const expired = await service.enqueue({ ...args, idempotencyKey: 'email-expired-key' });
    await pool.query("UPDATE esl_email_jobs SET status = 'sending', lease_until = NOW() - INTERVAL '1 second' WHERE id = $1", [expired.id]);
    const previousCalls = calls.length;
    await service.processBatch();
    assert.equal((await service.status(expired.id)).status, 'unknown');
    assert.equal(calls.length, previousCalls);
    const revoked = await service.enqueue({ ...args, idempotencyKey: 'email-revoked-key' });
    await pool.query('UPDATE app_users SET active = FALSE WHERE id = $1', [actor]);
    await service.processBatch();
    assert.equal((await service.status(revoked.id)).errorCode, 'EMAIL_REQUESTOR_INACTIVE');
    assert.equal(calls.length, previousCalls);
    const rotated = await service.enqueue({ ...args, idempotencyKey: 'email-rotation-key' });
    const newEnvironment = { V2_SECRET_ENCRYPTION_KEY: randomBytes(32).toString('base64'), V2_SECRET_ENCRYPTION_KEY_PREVIOUS: env.V2_SECRET_ENCRYPTION_KEY };
    const rotatedService = createEmailService({ database: pool, environment: newEnvironment });
    assert.ok((await rotatedService.rotatePayloads()).rotated > 0);
    const cipher = (await pool.query('SELECT payload_ciphertext FROM esl_email_jobs WHERE id = $1', [rotated.id])).rows[0].payload_ciphertext;
    const { decryptSecret } = require('../src/security/secret-box');
    assert.equal(decryptSecret(cipher, `email:${rotated.id}`, { V2_SECRET_ENCRYPTION_KEY: newEnvironment.V2_SECRET_ENCRYPTION_KEY }).text, input.text);
    await pool.query("UPDATE esl_email_jobs SET created_at = NOW() - INTERVAL '8 days' WHERE id = $1", [rotated.id]);
    assert.equal((await rotatedService.purgeExpired()).purged, 1);
    assert.equal((await service.status(rotated.id)).status, 'failed');
    await assert.rejects(service.retry(rotated.id), { code: 'EMAIL_NOT_RETRYABLE' });
    await pool.query('DELETE FROM esl_email_jobs WHERE requested_by = $1', [actor]);
    await pool.query('DELETE FROM app_users WHERE id = $1', [actor]);
  });

  await t.test('a duplicate provider product identity is rejected before it can overwrite remote data', async () => {
    const { createProductSyncService } = require('../src/production/product-sync.service');
    const first = await addProduct('COLLIDING-GTIN');
    const second = await addProduct('COLLIDING-GTIN');
    const calls = [];
    const sync = createProductSyncService({ database: pool, logger: { error() {} }, registry: { list: () => [{
      ...adapter, productPublicationIdempotent: true,
      publishProduct: async ({ product }) => { calls.push(product.id); return { externalId: product.gtin }; },
    }] } });
    await sync.updatePrice({ companyId, productId: first, price: 10 });
    while (await sync.processBatch());
    await sync.updatePrice({ companyId, productId: second, price: 99 });
    while (await sync.processBatch());
    assert.deepEqual(calls, [first]);
    const rejected = (await pool.query('SELECT status, error_code FROM esl_product_sync_jobs WHERE product_id = $1', [second])).rows[0];
    assert.deepEqual(rejected, { status: 'failed', error_code: 'PRODUCT_IDENTITY_CONFLICT' });
    await pool.query('DELETE FROM esl_product_sync_jobs WHERE product_id = ANY($1::uuid[])', [[first, second]]);
    const labelId = await addLabel('IDENTITY-CONFLICT-TAG');
    const binding = createSimulatorBindingService({ database: pool, mode: 'production', registry: { list: () => [{
      ...adapter, publishProduct: async () => { throw new Error('must not publish conflicting identity'); },
      bindLabel: async () => { throw new Error('must not bind conflicting identity'); },
    }] } });
    const rejectedBind = await binding.bind({ companyId, productId: second, labelId, idempotencyKey: 'identity-conflict', correlationId: 'identity' });
    assert.equal(rejectedBind.status, 'rejected');
    assert.equal(rejectedBind.code, 'PRODUCT_IDENTITY_CONFLICT');
    assert.equal(await bindingStatus(rejectedBind.bindingId), 'failed');
    assert.equal(await labelStatus(labelId), 'available');
    const replay = await binding.bind({ companyId, productId: second, labelId, idempotencyKey: 'identity-conflict', correlationId: 'identity' });
    assert.equal(replay.code, 'PRODUCT_IDENTITY_CONFLICT');
  });

  await t.test('a later revision cannot be lost while an older price is being published', async () => {
    const { createProductSyncService } = require('../src/production/product-sync.service');
    const productId = await addProduct('CONCURRENT-PRICE');
    const prices = [];
    let started;
    let release;
    const sending = new Promise((resolve) => { started = resolve; });
    const gate = new Promise((resolve) => { release = resolve; });
    let pause = true;
    const sync = createProductSyncService({ database: pool, registry: { list: () => [{ ...adapter, productPublicationIdempotent: true,
      publishProduct: async ({ product }) => {
        prices.push(product.price);
        if (pause) { pause = false; started(); await gate; }
        return { externalId: product.gtin };
      },
    }] } });
    await sync.updatePrice({ companyId, productId, price: 20 });
    const first = sync.processBatch();
    await sending;
    await sync.updatePrice({ companyId, productId, price: 21 });
    release();
    await first;
    while (await sync.processBatch());
    assert.deepEqual(prices, [20, 21]);
    assert.equal((await pool.query('SELECT status FROM esl_product_sync_jobs WHERE product_id = $1', [productId])).rows[0].status, 'synced');
    await pool.query('DELETE FROM esl_product_sync_jobs WHERE product_id = $1', [productId]);
  });

  await t.test('a synchronous crash reservation is reconciled and its old key does not remain pending forever', async () => {
    const productId = await addProduct('CRASH-RECOVERY');
    const labelId = await addLabel('CRASH-TAG');
    failNext = 'bind-lost';
    const result = await bindings.bind({ companyId, productId, labelId, idempotencyKey: 'crash-recovery', correlationId: 'crash' });
    const operationId = (await pool.query('UPDATE esl_operation_logs SET normalized_code = NULL WHERE local_id = $1 RETURNING id', [result.bindingId])).rows[0].id;
    assert.equal((await reconciliation.reconcile({ companyId, operationId })).released, 1);
    const replay = await bindings.bind({ companyId, productId, labelId, idempotencyKey: 'crash-recovery', correlationId: 'crash' });
    assert.equal(replay.status, 'rejected');
    assert.equal(replay.code, 'RECONCILED_NOT_APPLIED');
  });

  await t.test('disabling a connection after queueing blocks provider side effects', async () => {
    const productId = await addProduct('DISABLED-QUEUE');
    const labelId = await addLabel('DISABLED-TAG');
    const queued = createSimulatorBindingService({ database: pool, registry, mode: 'production', outbox: true });
    const result = await queued.bind({ companyId, productId, labelId, idempotencyKey: 'disable-after-queue', correlationId: 'disabled' });
    await pool.query("UPDATE esl_connections SET status = 'disabled' WHERE id = $1", [connectionId]);
    const worker = createOutboxWorker({ database: pool, bindings: queued });
    await worker.processBatch();
    assert.equal(remote.has('DISABLED-TAG'), false);
    assert.equal(await bindingStatus(result.bindingId), 'pending');
    await pool.query("UPDATE esl_connections SET status = 'active' WHERE id = $1", [connectionId]);
    const operationId = (await pool.query('SELECT id FROM esl_operation_logs WHERE local_id = $1', [result.bindingId])).rows[0].id;
    assert.equal((await reconciliation.reconcile({ companyId, operationId })).released, 1);
  });

  await t.test('concurrent binds of one label let exactly one win', async () => {
    const [p1, p2, labelId] = [await addProduct('P2'), await addProduct('P3'), await addLabel('L2')];
    const results = await Promise.all([
      bindings.bind({ companyId, productId: p1, labelId, idempotencyKey: 'race-key-1', correlationId: 'c' }),
      bindings.bind({ companyId, productId: p2, labelId, idempotencyKey: 'race-key-2', correlationId: 'c' }),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), ['rejected', 'succeeded']);
    const active = await pool.query("SELECT count(*)::int AS n FROM product_label_bindings WHERE label_id = $1 AND status IN ('pending','active')", [labelId]);
    assert.equal(active.rows[0].n, 1);
  });

  await t.test('concurrent reconciliation settles a reservation only once', async () => {
    const productId = await addProduct('CONCURRENT-RECONCILE');
    const labelId = await addLabel('RECONCILE-TAG');
    failNext = 'bind-applied';
    const bound = await bindings.bind({ companyId, productId, labelId, idempotencyKey: 'concurrent-reconcile', correlationId: 'concurrent' });
    const operationId = (await pool.query('SELECT id FROM esl_operation_logs WHERE local_id = $1', [bound.bindingId])).rows[0].id;
    const results = await Promise.all([reconciliation.reconcile({ companyId, operationId }), reconciliation.reconcile({ companyId, operationId })]);
    assert.equal(results.reduce((total, result) => total + result.confirmed, 0), 1);
    assert.equal(await bindingStatus(bound.bindingId), 'active');
    assert.equal(await labelStatus(labelId), 'bound');
  });

  await t.test('late bind and unbind receipts cannot overwrite an operation already reconciled as failed', async () => {
    for (const kind of ['bind', 'unbind']) {
      const productId = await addProduct(`LATE-${kind}`);
      const labelId = await addLabel(`LATE-TAG-${kind}`);
      let release;
      let started;
      const gate = new Promise((resolve) => { release = resolve; });
      const sending = new Promise((resolve) => { started = resolve; });
      const late = createSimulatorBindingService({ database: pool, mode: 'production', registry: { list: () => [{ ...adapter,
        [kind === 'bind' ? 'bindLabel' : 'unbindLabel']: async () => { started(); await gate; return { status: kind === 'bind' ? 'bound' : 'unbound' }; },
      }] } });
      const prior = kind === 'unbind' ? await bindings.bind({ companyId, productId, labelId, idempotencyKey: `late-prepare-${kind}`, correlationId: 'late-test' }) : null;
      const pending = kind === 'bind' ? late.bind({ companyId, productId, labelId, idempotencyKey: 'late-bind-intent', correlationId: 'late-test' })
        : late.unbind({ companyId, bindingId: prior.bindingId, idempotencyKey: 'late-unbind-intent', correlationId: 'late-test' });
      await sending;
      const operationId = (await pool.query("SELECT id FROM esl_operation_logs WHERE operation_type = $1 AND redacted_payload->>'labelId' = $2 AND status = 'pending'", [kind, labelId])).rows[0].id;
      assert.equal((await reconciliation.reconcile({ companyId, operationId })).released, 1);
      release();
      assert.equal((await pending).status, 'pending');
      assert.equal((await pool.query('SELECT status FROM esl_operation_logs WHERE id = $1', [operationId])).rows[0].status, 'failed');
      assert.equal(await labelStatus(labelId), kind === 'bind' ? 'available' : 'bound');
    }
  });

  await t.test('reconciliation does not access a disabled provider connection', async () => {
    const productId = await addProduct('DISABLED-RECONCILE');
    const labelId = await addLabel('DISABLED-RECONCILE-TAG');
    failNext = 'bind-lost';
    const bound = await bindings.bind({ companyId, productId, labelId, idempotencyKey: 'disabled-reconcile', correlationId: 'disabled-test' });
    const operationId = (await pool.query('SELECT id FROM esl_operation_logs WHERE local_id = $1', [bound.bindingId])).rows[0].id;
    await pool.query("UPDATE esl_connections SET status = 'disabled' WHERE id = $1", [connectionId]);
    let queries = 0;
    const isolated = createReconciliationService({ database: pool, graceMs: 0, registry: { list: () => [{ ...adapter, listLabels: async () => { queries++; return []; } }] } });
    const result = await isolated.reconcile({ companyId, operationId });
    assert.equal(result.unresolved, 1);
    assert.equal(result.details[0].reason, 'PROVIDER_CONNECTION_INACTIVE');
    assert.equal(queries, 0);
    await pool.query("UPDATE esl_connections SET status = 'active' WHERE id = $1", [connectionId]);
    await reconciliation.reconcile({ companyId, operationId });
  });

  await t.test('reconciliation confirms a bind that reached the provider', async () => {
    const [productId, labelId] = [await addProduct('P4'), await addLabel('L4')];
    failNext = 'bind-applied';
    const result = await bindings.bind({ companyId, productId, labelId, idempotencyKey: 'unk-key-1', correlationId: 'c' });
    assert.equal(result.code, 'OPERATION_OUTCOME_UNKNOWN');
    assert.equal(await bindingStatus(result.bindingId), 'pending');
    const summary = await reconciliation.reconcile({ companyId });
    assert.equal(summary.confirmed, 1);
    assert.equal(await bindingStatus(result.bindingId), 'active');
    assert.equal(await labelStatus(labelId), 'bound');
  });

  await t.test('reconciliation atomically schedules the screen refresh after confirming an ambiguous bind', async () => {
    const { createProductSyncService } = require('../src/production/product-sync.service');
    const productId = await addProduct('RECONCILE-REFRESH');
    const labelId = await addLabel('RECONCILE-REFRESH-TAG');
    const refreshed = [];
    const scopedRegistry = { list: () => [{ ...adapter, productPublicationIdempotent: true,
      refreshLabels: async ({ labels }) => { refreshed.push(...labels.map((label) => label.displayCode)); return { refreshed: labels.length }; },
    }] };
    const productSync = createProductSyncService({ database: pool, registry: scopedRegistry });
    const recovery = createReconciliationService({ database: pool, registry: scopedRegistry, productSync, graceMs: 0 });
    failNext = 'bind-applied';
    const pending = await bindings.bind({ companyId, productId, labelId, idempotencyKey: 'reconcile-refresh', correlationId: 'refresh' });
    const operationId = (await pool.query('SELECT id FROM esl_operation_logs WHERE local_id = $1', [pending.bindingId])).rows[0].id;
    assert.equal((await recovery.reconcile({ companyId, operationId })).confirmed, 1);
    assert.equal((await pool.query('SELECT status FROM esl_product_sync_jobs WHERE product_id = $1', [productId])).rows[0].status, 'queued');
    while (await productSync.processBatch());
    assert.deepEqual(refreshed, ['RECONCILE-REFRESH-TAG']);
    await pool.query('DELETE FROM esl_product_sync_jobs WHERE product_id = $1', [productId]);
  });

  await t.test('reconciliation releases a bind the provider never applied', async () => {
    const [productId, labelId] = [await addProduct('P5'), await addLabel('L5')];
    failNext = 'bind-lost';
    const result = await bindings.bind({ companyId, productId, labelId, idempotencyKey: 'unk-key-2', correlationId: 'c' });
    const summary = await reconciliation.reconcile({ companyId });
    assert.equal(summary.released, 1);
    assert.equal(await bindingStatus(result.bindingId), 'failed');
    assert.equal(await labelStatus(labelId), 'available');
    const retry = await bindings.bind({ companyId, productId, labelId, idempotencyKey: 'unk-key-3', correlationId: 'c' });
    assert.equal(retry.status, 'succeeded');
  });

  await t.test('reconciliation confirms an unbind that reached the provider', async () => {
    const [productId, labelId] = [await addProduct('P6'), await addLabel('L6')];
    const bound = await bindings.bind({ companyId, productId, labelId, idempotencyKey: 'unk-key-4', correlationId: 'c' });
    failNext = 'unbind-applied';
    const result = await bindings.unbind({ companyId, bindingId: bound.bindingId, idempotencyKey: 'unk-key-5', correlationId: 'c' });
    assert.equal(result.code, 'OPERATION_OUTCOME_UNKNOWN');
    const summary = await reconciliation.reconcile({ companyId });
    assert.equal(summary.confirmed, 1);
    assert.equal(await bindingStatus(bound.bindingId), 'unbound');
    assert.equal(await labelStatus(labelId), 'available');
  });

  await t.test('reconciliation leaves conflicting provider state for manual review', async () => {
    const [productId, labelId] = [await addProduct('P7'), await addLabel('L7')];
    failNext = 'bind-lost';
    const result = await bindings.bind({ companyId, productId, labelId, idempotencyKey: 'unk-key-6', correlationId: 'c' });
    remote.set('L7', 'SOMETHING-ELSE');
    const summary = await reconciliation.reconcile({ companyId });
    assert.equal(summary.unresolved, 1);
    assert.equal(await bindingStatus(result.bindingId), 'pending');
  });

  const queued = createSimulatorBindingService({ database: pool, registry, mode: 'production', outbox: true });
  const events = [];
  const worker = createOutboxWorker({
    database: pool, bindings: queued, baseBackoffMs: 0, breakerThreshold: 99, logger: { error() {} }, onEvent: (event) => events.push(event),
  });
  const outboxRow = async (operationId) => (await pool.query('SELECT status, attempts, last_error_code FROM esl_outbox WHERE operation_id = $1', [operationId])).rows[0];
  const opCode = async (operationId) => (await pool.query('SELECT status, normalized_code FROM esl_operation_logs WHERE id = $1', [operationId])).rows[0];
  const operationOf = async (bindingId) => (await pool.query('SELECT last_operation_id::text AS id FROM product_label_bindings WHERE id = $1', [bindingId])).rows[0].id;

  await t.test('outbox: queued bind is applied by the worker exactly once', async () => {
    const [productId, labelId] = [await addProduct('Q1'), await addLabel('LQ1')];
    const queuedResult = await queued.bind({ companyId, productId, labelId, idempotencyKey: 'queue-key-1', correlationId: 'c' });
    assert.equal(queuedResult.code, 'OPERATION_QUEUED');
    assert.equal(remote.has('LQ1'), false);
    assert.equal(await bindingStatus(queuedResult.bindingId), 'pending');
    await Promise.all([worker.processBatch(), worker.processBatch()]);
    assert.equal(await bindingStatus(queuedResult.bindingId), 'active');
    assert.equal(await labelStatus(labelId), 'bound');
    assert.equal((await outboxRow(await operationOf(queuedResult.bindingId))).status, 'done');
    const unbound = await queued.unbind({ companyId, bindingId: queuedResult.bindingId, idempotencyKey: 'queue-key-2', correlationId: 'c' });
    assert.equal(unbound.code, 'OPERATION_QUEUED');
    await worker.processBatch();
    assert.equal(await bindingStatus(queuedResult.bindingId), 'unbound');
    assert.equal(await labelStatus(labelId), 'available');
  });

  await t.test('outbox: retryable pre-send failures are retried, then succeed', async () => {
    const [productId, labelId] = [await addProduct('Q2'), await addLabel('LQ2')];
    const original = adapter.bindLabel;
    let calls = 0;
    adapter.bindLabel = async (args) => {
      calls += 1;
      if (calls < 3) throw Object.assign(new Error('throttled'), { code: 'ZKONG_HTTP_ERROR', retryable: true, outcomeUnknown: false });
      return original(args);
    };
    try {
      const result = await queued.bind({ companyId, productId, labelId, idempotencyKey: 'queue-key-3', correlationId: 'c' });
      for (let i = 0; i < 4; i += 1) await worker.processBatch();
      assert.equal(calls, 3);
      assert.equal(await bindingStatus(result.bindingId), 'active');
      assert.equal((await outboxRow(await operationOf(result.bindingId))).attempts, 2);
    } finally { adapter.bindLabel = original; }
  });

  await t.test('outbox: exhausted retries become an unknown outcome for reconciliation', async () => {
    const [productId, labelId] = [await addProduct('Q3'), await addLabel('LQ3')];
    const original = adapter.bindLabel;
    adapter.bindLabel = async () => { throw Object.assign(new Error('throttled'), { code: 'ZKONG_HTTP_ERROR', retryable: true, outcomeUnknown: false }); };
    try {
      const result = await queued.bind({ companyId, productId, labelId, idempotencyKey: 'queue-key-4', correlationId: 'c' });
      for (let i = 0; i < 6; i += 1) await worker.processBatch();
      const operationId = await operationOf(result.bindingId);
      assert.equal((await outboxRow(operationId)).status, 'dead');
      assert.equal((await opCode(operationId)).normalized_code, 'OPERATION_OUTCOME_UNKNOWN');
      const summary = await reconciliation.reconcile({ companyId });
      assert.equal(summary.released, 1);
      assert.equal(await labelStatus(labelId), 'available');
    } finally { adapter.bindLabel = original; }
  });

  await t.test('outbox: an expired lease is never replayed and is reconciled instead', async () => {
    const [productId, labelId] = [await addProduct('Q4'), await addLabel('LQ4')];
    const result = await queued.bind({ companyId, productId, labelId, idempotencyKey: 'queue-key-5', correlationId: 'c' });
    const operationId = await operationOf(result.bindingId);
    await pool.query("UPDATE esl_outbox SET status = 'leased', attempts = 1, lease_until = NOW() - INTERVAL '1 minute' WHERE operation_id = $1", [operationId]);
    await worker.processBatch();
    assert.equal((await outboxRow(operationId)).last_error_code, 'LEASE_EXPIRED');
    assert.equal(remote.has('LQ4'), false);
    assert.equal((await opCode(operationId)).normalized_code, 'OPERATION_OUTCOME_UNKNOWN');
    const summary = await reconciliation.reconcile({ companyId });
    assert.equal(summary.released, 1);
  });

  await t.test('access point sync upserts, marks vanished ones offline and stays company-scoped', async () => {
    const { createProvisioningService } = require('../src/production/provisioning.service');
    const storeId = randomUUID();
    await pool.query('INSERT INTO stores (id, company_id, code, name) VALUES ($1, $2, $3, $3)', [storeId, companyId, `ap-${storeId.slice(0, 8)}`]);
    await pool.query(
      'INSERT INTO esl_store_mappings (id, company_id, connection_id, store_id, external_id) VALUES ($1, $2, $3, $4, $5)',
      [randomUUID(), companyId, connectionId, storeId, `ap-${storeId}`],
    );
    let remote = [
      { mac: 'AABBCCDDEE01', externalId: '1', name: 'AP1', model: 'M', serialNumber: 'S', online: true, operstate: 1, comment: null, raw: { id: 1 } },
      { mac: 'AABBCCDDEE02', externalId: '2', name: 'AP2', model: null, serialNumber: null, online: true, operstate: 1, comment: null, raw: { id: 2 } },
    ];
    const adapter = { adapterKey: 'zkong', simulated: false, capabilities: { accessPoints: true }, listAccessPoints: async () => remote };
    const service = createProvisioningService({ prisma, secretStore: createSecretStore({ prisma, environment: env }), registry: { list: () => [adapter] } });

    assert.deepEqual(await service.syncAccessPoints({ companyId, connectionId, storeId }), { synced: 2, markedOffline: 0 });
    remote = [{ ...remote[0], name: 'AP1-renamed' }];
    assert.deepEqual(await service.syncAccessPoints({ companyId, connectionId, storeId }), { synced: 1, markedOffline: 1 });
    const listed = await service.listAccessPoints({ companyId, storeId });
    assert.deepEqual(listed.map((ap) => [ap.name, ap.online]), [['AP1-renamed', true], ['AP2', false]]);
    assert.deepEqual(await service.listAccessPoints({ companyId: randomUUID(), storeId }), []);
  });

  await t.test('template sync upserts, disables vanished templates and stays company-scoped', async () => {
    const { createProvisioningService } = require('../src/production/provisioning.service');
    const storeId = randomUUID();
    await pool.query('INSERT INTO stores (id, company_id, code, name) VALUES ($1, $2, $3, $3)', [storeId, companyId, `tp-${storeId.slice(0, 8)}`]);
    await pool.query(
      'INSERT INTO esl_store_mappings (id, company_id, connection_id, store_id, external_id) VALUES ($1, $2, $3, $4, $5)',
      [randomUUID(), companyId, connectionId, storeId, `tp-${storeId}`],
    );
    const make = (id, name) => ({ externalId: id, name, sceneNumber: 1, hardwareType: '3', size: '2.9', resolution: null, attrCategory: null, attrName: null, itemCount: 1, enabled: true, raw: { id } });
    let remote = [make('1', 'A'), make('2', 'B')];
    const adapter = { adapterKey: 'zkong', simulated: false, capabilities: { templates: true, media: true }, listTemplates: async () => remote };
    const service = createProvisioningService({ prisma, secretStore: createSecretStore({ prisma, environment: env }), registry: { list: () => [adapter] } });

    assert.deepEqual(await service.syncTemplates({ companyId, connectionId, storeId }), { synced: 2, disabled: 0 });
    remote = [make('1', 'A-renamed')];
    assert.deepEqual(await service.syncTemplates({ companyId, connectionId, storeId }), { synced: 1, disabled: 1 });
    assert.deepEqual((await service.listTemplates({ companyId, storeId })).map((t) => [t.name, t.enabled]), [['A-renamed', true], ['B', false]]);
    assert.deepEqual(await service.listTemplates({ companyId: randomUUID(), storeId }), []);
  });

  await t.test('media upload validates the image, stores only the reference and stays company-scoped', async () => {
    const { createProvisioningService } = require('../src/production/provisioning.service');
    const storeId = randomUUID();
    await pool.query('INSERT INTO stores (id, company_id, code, name) VALUES ($1, $2, $3, $3)', [storeId, companyId, `md-${storeId.slice(0, 8)}`]);
    await pool.query(
      'INSERT INTO esl_store_mappings (id, company_id, connection_id, store_id, external_id) VALUES ($1, $2, $3, $4, $5)',
      [randomUUID(), companyId, connectionId, storeId, `md-${storeId}`],
    );
    const calls = [];
    const adapter = {
      adapterKey: 'zkong', simulated: false, capabilities: { media: true },
      uploadProductImage: async (request) => { calls.push(request); return { mediaPath: '/pic/x.png' }; },
    };
    const service = createProvisioningService({ prisma, secretStore: createSecretStore({ prisma, environment: env }), registry: { list: () => [adapter] } });
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32, 1)]);
    const base = { companyId, connectionId, storeId, barCode: 'B1', picNum: 1 };

    const stored = await service.uploadProductImage({ ...base, contentType: 'image/png', dataBase64: png.toString('base64') });
    assert.equal(stored.mediaPath, '/pic/x.png');
    assert.equal(calls.length, 1);
    const row = (await pool.query('SELECT media_path, size_bytes, sha256 FROM esl_media WHERE id = $1', [stored.id])).rows[0];
    assert.equal(row.size_bytes, png.length);
    assert.equal(row.sha256.length, 64);

    await assert.rejects(service.uploadProductImage({ ...base, contentType: 'image/jpeg', dataBase64: png.toString('base64') }), { code: 'MEDIA_TYPE_UNSUPPORTED' });
    await assert.rejects(service.uploadProductImage({ ...base, contentType: 'image/png', dataBase64: Buffer.from('<svg/>').toString('base64') }), { code: 'MEDIA_TYPE_UNSUPPORTED' });
    await assert.rejects(service.uploadProductImage({ ...base, contentType: 'image/png', dataBase64: Buffer.alloc(600 * 1024, 1).toString('base64') }), { code: 'MEDIA_TOO_LARGE' });
    await assert.rejects(service.uploadProductImage({ ...base, contentType: 'image/png', dataBase64: 'not base64!' }), { code: 'MEDIA_INVALID' });
    assert.equal(calls.length, 1);
    assert.equal((await service.listMedia({ companyId, storeId })).length, 1);
    assert.deepEqual(await service.listMedia({ companyId: randomUUID(), storeId }), []);
  });

  await t.test('price update saves, republishes and refreshes bound labels; provider failure keeps the price', async () => {
    const { createProvisioningService } = require('../src/production/provisioning.service');
    const storeId = randomUUID();
    const productId = randomUUID();
    const labelId = randomUUID();
    await pool.query('INSERT INTO stores (id, company_id, code, name) VALUES ($1, $2, $3, $3)', [storeId, companyId, `pr-${storeId.slice(0, 8)}`]);
    await pool.query(
      'INSERT INTO esl_store_mappings (id, company_id, connection_id, store_id, external_id) VALUES ($1, $2, $3, $4, $5)',
      [randomUUID(), companyId, connectionId, storeId, `pr-${storeId}`],
    );
    await pool.query('INSERT INTO products (id, company_id, store_id, sku, gtin, title, price) VALUES ($1, $2, $3, $4, $4, $4, 1)', [productId, companyId, storeId, `PR-${productId.slice(0, 8)}`]);
    await pool.query("INSERT INTO labels (id, company_id, connection_id, store_id, display_code, status) VALUES ($1, $2, $3, $4, $5, 'bound')", [labelId, companyId, connectionId, storeId, `L-${labelId.slice(0, 8)}`]);
    await pool.query("INSERT INTO product_label_bindings (id, company_id, connection_id, label_id, product_id, status) VALUES ($1, $2, $3, $4, $5, 'active')", [randomUUID(), companyId, connectionId, labelId, productId]);

    const calls = [];
    let failPublish = false;
    const adapter = {
      adapterKey: 'zkong', simulated: false, capabilities: { products: true },
      publishProduct: async (request) => { if (failPublish) throw Object.assign(new Error('down'), { code: 'ZKONG_TIMEOUT' }); calls.push(['publish', request.product.price]); },
      refreshLabels: async (request) => { calls.push(['refresh', request.labels.length]); return { refreshed: request.labels.length }; },
    };
    const service = createProvisioningService({ prisma, secretStore: createSecretStore({ prisma, environment: env }), registry: { list: () => [adapter] } });

    const ok = await service.updateProductPrice({ companyId, productId, price: 12.5 });
    assert.deepEqual([ok.previousPrice, ok.price, ok.providerSync, ok.refreshedLabels], [1, 12.5, 'synced', 1]);
    assert.deepEqual(calls, [['publish', 12.5], ['refresh', 1]]);
    assert.equal(Number((await pool.query('SELECT price FROM products WHERE id = $1', [productId])).rows[0].price), 12.5);

    failPublish = true;
    const failed = await service.updateProductPrice({ companyId, productId, price: 20 });
    assert.deepEqual([failed.providerSync, failed.errorCode], ['failed', 'ZKONG_TIMEOUT']);
    assert.equal(Number((await pool.query('SELECT price FROM products WHERE id = $1', [productId])).rows[0].price), 20);

    await assert.rejects(service.updateProductPrice({ companyId, productId, price: -1 }), { code: 'INVALID_PRICE' });
    await assert.rejects(service.updateProductPrice({ companyId, productId, price: '5' }), { code: 'INVALID_PRICE' });
    await assert.rejects(service.updateProductPrice({ companyId: randomUUID(), productId, price: 5 }), { code: 'PRODUCT_NOT_FOUND' });
  });

  await t.test('extended product fields are published with price updates and persisted by the store import', async () => {
    const { createProvisioningService } = require('../src/production/provisioning.service');
    const storeId = randomUUID();
    const productId = randomUUID();
    const code = `EX-${productId.slice(0, 8)}`;
    await pool.query('INSERT INTO stores (id, company_id, code, name) VALUES ($1, $2, $3, $3)', [storeId, companyId, `ex-${storeId.slice(0, 8)}`]);
    await pool.query(
      'INSERT INTO esl_store_mappings (id, company_id, connection_id, store_id, external_id) VALUES ($1, $2, $3, $4, $5)',
      [randomUUID(), companyId, connectionId, storeId, `ex-${storeId}`],
    );
    await pool.query(
      `INSERT INTO products (id, company_id, store_id, sku, gtin, title, price, original_price, promotion_text, unit_name, attr_category, attr_name, cust_features)
       VALUES ($1, $2, $3, $4, $4, $4, 1, 9.5, 'Oferta', 2, 'cat', 'nom', $5::jsonb)`,
      [productId, companyId, storeId, code, JSON.stringify({ custFeature1: 'Empresa' })],
    );
    const published = [];
    const adapter = {
      adapterKey: 'zkong', simulated: false, capabilities: { products: true },
      publishProduct: async (request) => { published.push(request.product); },
      listProducts: async () => [{
        externalId: code, sku: code, title: 'Importado', price: 3, originalPrice: 4, promotionText: 'Promo', unitName: 1,
        attrCategory: 'c2', attrName: 'n2', custFeatures: { custFeature2: 'Tienda' },
      }],
      listLabels: async () => [],
    };
    const service = createProvisioningService({ prisma, secretStore: createSecretStore({ prisma, environment: env }), registry: { list: () => [adapter] } });

    await service.updateProductPrice({ companyId, productId, price: 7 });
    assert.deepEqual(
      [published[0].originalPrice, published[0].promotionText, published[0].unitName, published[0].attrCategory, published[0].attrName, published[0].custFeatures],
      [9.5, 'Oferta', 2, 'cat', 'nom', { custFeature1: 'Empresa' }],
    );

    await service.importStore({ companyId, connectionId, storeId });
    const row = (await pool.query('SELECT title, original_price, promotion_text, unit_name, attr_category, attr_name, cust_features FROM products WHERE id = $1', [productId])).rows[0];
    assert.deepEqual([row.title, Number(row.original_price), row.promotion_text, row.unit_name, row.attr_category, row.attr_name], ['Importado', 4, 'Promo', 1, 'c2', 'n2']);
    assert.deepEqual(row.cust_features, { custFeature2: 'Tienda' });
  });

  await t.test('Prisma secret store encrypts and scopes secrets in the real schema', async () => {
    const store = createSecretStore({ prisma, environment: env });
    assert.deepEqual(await store.save({ connectionId, companyId, secret: { password: 'pw' } }), { secretVersion: 2 });
    const raw = (await pool.query('SELECT secret_ciphertext, secret_ref FROM esl_connections WHERE id = $1', [connectionId])).rows[0];
    assert.ok(!raw.secret_ciphertext.includes('pw'));
    assert.deepEqual(await store.load({ connectionId, companyId }), { password: 'pw' });
    assert.equal(await store.load({ connectionId, companyId: randomUUID() }), null);

    const rotated = createSecretStore({
      prisma,
      environment: { V2_SECRET_ENCRYPTION_KEY: randomBytes(32).toString('base64'), V2_SECRET_ENCRYPTION_KEY_PREVIOUS: env.V2_SECRET_ENCRYPTION_KEY },
    });
    assert.deepEqual(await rotated.reencryptAll(), { rotated: 1, current: 0 });
    assert.deepEqual(await rotated.load({ connectionId, companyId }), { password: 'pw' });
    assert.deepEqual(await rotated.reencryptAll(), { rotated: 0, current: 1 });
    await assert.rejects(store.load({ connectionId, companyId }));
  });
});
