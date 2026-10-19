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
      assert.equal((await outboxRow(await operationOf(result.bindingId))).attempts, 3);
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
      adapterKey: 'zkong', simulated: false, capabilities: {},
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
      adapterKey: 'zkong', simulated: false, capabilities: {},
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
