'use strict';

const assert = require('node:assert/strict');
const { randomUUID, randomBytes } = require('node:crypto');
const { performance, monitorEventLoopDelay } = require('node:perf_hooks');
const fs = require('node:fs/promises');
const path = require('node:path');
const express = require('express');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');
const { createProductSyncService } = require('../src/production/product-sync.service');
const { createDemoRouter } = require('../src/demo/demo.routes');
const { createAuthenticationMiddleware, requireRoles } = require('../src/auth/auth.middleware');

const option = (name, fallback) => process.argv.find((argument) => argument.startsWith(`--${name}=`))?.split('=').slice(1).join('=') ?? fallback;
const integer = (name, fallback, min, max) => {
  const value = Number(option(name, fallback));
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`Invalid --${name}`);
  return value;
};
const percentile = (values, fraction) => values.length ? Number([...values].sort((first, second) => first - second)[Math.min(values.length - 1, Math.floor(values.length * fraction))].toFixed(2)) : 0;

async function main() {
  const url = process.env.V2_LOAD_DATABASE_URL;
  if (!url || !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname)) throw new Error('V2_LOAD_DATABASE_URL must point to disposable loopback PostgreSQL, never RDS.');
  const productsPerCompany = integer('products', 5000, 100, 50000);
  const companyCount = integer('companies', 2, 2, 4);
  const storeCount = integer('stores', 4, 2, 8);
  const workers = integer('workers', 8, 1, 16);
  const importRows = integer('import-rows', 5000, 1, 5000);
  const requests = integer('requests', 100, 10, 500);
  const asyncImport = option('async-import', 'false') === 'true';
  const schema = `load_${randomBytes(6).toString('hex')}`;
  const admin = new Pool({ connectionString: url, max: 1 });
  await admin.query(`CREATE SCHEMA ${schema}`);
  const database = new Pool({ connectionString: url, options: `-c search_path=${schema}`, max: workers + 10 });
  const dbDirectory = path.resolve(__dirname, '../../../infrastructure/db');
  const accounts = new Map();
  const companies = [];
  const calls = new Map();
  const failedOnce = new Set();
  const jobTimes = [];
  let published = 0;
  let refreshed = 0;
  let faultInjection = true;
  let providerFailures = 0;
  let unexpectedErrors = 0;
  let server;
  const lag = monitorEventLoopDelay({ resolution: 20 });
  lag.enable();
  const started = performance.now();
  try {
    await database.query(await fs.readFile(path.join(dbDirectory, 'fast-price-v2.schema.sql'), 'utf8'));
    for (const file of (await fs.readdir(path.join(dbDirectory, 'migrations'))).sort()) {
      if (file !== '003_add_v2_authentication.sql') await database.query(await fs.readFile(path.join(dbDirectory, 'migrations', file), 'utf8'));
    }
    const providers = [];
    for (const adapterKey of ['load-a', 'load-b']) {
      const id = randomUUID();
      providers.push({ id, adapterKey });
      await database.query(`INSERT INTO esl_providers (id,code,display_name,adapter_key,adapter_version,config_schema,capabilities)
        VALUES ($1,$2,$2,$2,'test','{}','{"products":true}')`, [id, adapterKey]);
    }
    const jwtSecret = randomBytes(48).toString('hex');
    for (let companyNumber = 0; companyNumber < companyCount; companyNumber++) {
      const companyId = randomUUID();
      const userId = randomUUID();
      const stores = [];
      companies.push({ id: companyId, stores, companyNumber, token: jwt.sign({ sub: userId, role: 'customer', companyId, tokenVersion: 0 }, jwtSecret,
        { algorithm: 'HS256', issuer: 'fast-price-v2', audience: 'fast-price-v2', expiresIn: '1h' }) });
      await database.query("INSERT INTO companies (id,code,name) VALUES ($1,$2,$2)", [companyId, `LOAD-${companyNumber}`]);
      await database.query("INSERT INTO app_users (id,email,password_hash,display_name,role,company_id) VALUES ($1,$2,'not-a-login-hash','Load customer','customer',$3)", [userId, `${userId}@example.com`, companyId]);
      for (let storeNumber = 0; storeNumber < storeCount; storeNumber++) {
        const storeId = randomUUID();
        stores.push(storeId);
        await database.query('INSERT INTO stores (id,company_id,code,name) VALUES ($1,$2,$3,$3)', [storeId, companyId, `S${storeNumber}`]);
        for (const provider of providers) {
          const connectionId = randomUUID();
          const externalStoreId = `T${companyNumber}-S${storeNumber}-${provider.adapterKey}`;
          accounts.set(connectionId, { companyId, companyNumber, storeNumber, externalStoreId, adapterKey: provider.adapterKey });
          await database.query("INSERT INTO esl_connections (id,company_id,provider_id,name,status) VALUES ($1,$2,$3,$4,'active')", [connectionId, companyId, provider.id, externalStoreId]);
          await database.query('INSERT INTO esl_store_mappings (id,company_id,connection_id,store_id,external_id) VALUES ($1,$2,$3,$4,$5)', [randomUUID(), companyId, connectionId, storeId, externalStoreId]);
        }
      }
      await database.query(`INSERT INTO products (id,company_id,store_id,sku,gtin,title,price)
        SELECT gen_random_uuid(),$1,store.id,$3 || '-P' || item::text,'G' || item::text,'Product ' || item::text,1
        FROM generate_series(1,$2::int) AS item JOIN stores AS store ON store.company_id = $1 AND store.code = 'S' || ((item-1) % $4::int)::text`,
      [companyId, productsPerCompany, `T${companyNumber}`, storeCount]);
    }
    await database.query(`INSERT INTO labels (id,company_id,connection_id,store_id,display_code,status)
      SELECT gen_random_uuid(),product.company_id,mapping.connection_id,product.store_id,'tag-' || product.gtin,'bound'
      FROM products AS product JOIN esl_store_mappings AS mapping ON mapping.company_id = product.company_id AND mapping.store_id = product.store_id`);
    await database.query(`INSERT INTO product_label_bindings (id,company_id,connection_id,label_id,product_id,status,metadata)
      SELECT gen_random_uuid(),label.company_id,label.connection_id,label.id,product.id,'active',
        jsonb_build_object('storeId',label.store_id,'externalStoreId',mapping.external_id,'externalLabelId','opaque-' || label.display_code)
      FROM labels AS label JOIN products AS product ON product.company_id = label.company_id AND product.store_id = label.store_id AND label.display_code = 'tag-' || product.gtin
      JOIN esl_store_mappings AS mapping ON mapping.connection_id = label.connection_id AND mapping.store_id = label.store_id`);
    await database.query('ANALYZE');
    const seededMs = performance.now() - started;
    const adapters = providers.map(({ adapterKey }) => ({
      adapterKey, version: 'load-only', simulated: false, productPublicationIdempotent: true, capabilities: { products: true },
      externalProductId: (product) => adapterKey === 'load-a' ? product.gtin : `native-${product.id}`,
      async publishProduct({ connection, externalStoreId, product }) {
        const account = accounts.get(connection.id);
        const match = /^T(\d+)-P(\d+)$/.exec(product.sku);
        assert.ok(account && match);
        assert.equal(account.adapterKey, adapterKey);
        assert.equal(account.companyId, connection.companyId);
        assert.equal(account.externalStoreId, externalStoreId);
        assert.equal(account.companyNumber, Number(match[1]));
        assert.equal(account.storeNumber, (Number(match[2]) - 1) % storeCount);
        const key = `${connection.id}:${product.id}`;
        if (faultInjection && adapterKey === 'load-b' && Number(match[2]) % 25 === 0 && !failedOnce.has(key)) {
          failedOnce.add(key); providerFailures++;
          throw Object.assign(new Error('Injected rejection'), { code: 'LOAD_THROTTLED', retryable: true, outcomeUnknown: false });
        }
        calls.set(key, product.price);
        published++;
        return { externalId: adapterKey === 'load-a' ? product.gtin : `native-${product.id}`, connectionId: connection.id, simulated: false };
      },
      async refreshLabels({ connection, externalStoreId, labels }) {
        const account = accounts.get(connection.id);
        assert.equal(account.externalStoreId, externalStoreId);
        for (const label of labels) {
          const match = /^opaque-tag-G(\d+)$/.exec(label.displayCode);
          assert.ok(match);
          assert.equal(account.storeNumber, (Number(match[1]) - 1) % storeCount);
        }
        refreshed += labels.length;
        return { refreshed: labels.length };
      },
    }));
    const registry = { list: () => adapters };
    const service = createProductSyncService({ database, registry, logger: { error(_message, data) { if (data.code !== 'LOAD_THROTTLED') unexpectedErrors++; } } });
    const expectedJobs = productsPerCompany * companyCount * 2;
    for (const company of companies) assert.equal((await service.enqueue({ companyId: company.id, boundOnly: true })).queued, productsPerCompany * 2);
    const drain = async () => {
      const start = performance.now();
      await Promise.all(Array.from({ length: workers }, async () => {
        while (true) {
          const began = performance.now();
          const processed = await service.processBatch();
          if (!processed) break;
          jobTimes.push(performance.now() - began);
        }
      }));
      return Number((performance.now() - start).toFixed(2));
    };
    const firstDrainMs = await drain();
    faultInjection = false;
    await database.query("UPDATE esl_product_sync_jobs SET next_attempt_at = NOW() WHERE status = 'queued'");
    const recoveryMs = await drain();
    const firstSummary = (await database.query("SELECT COUNT(*)::int AS total,COUNT(*) FILTER (WHERE status = 'synced')::int AS synced FROM esl_product_sync_jobs")).rows[0];
    assert.deepEqual(firstSummary, { total: expectedJobs, synced: expectedJobs });
    assert.equal(calls.size, expectedJobs);
    const rows = (await database.query('SELECT gtin,sku,title FROM products WHERE company_id = $1 AND store_id = $2 ORDER BY sku LIMIT $3', [companies[0].id, companies[0].stores[0], importRows])).rows;
    const csv = ['gtin,sku,title,price', ...rows.map((row) => `${row.gtin},${row.sku},${row.title},2`)].join('\n');
    const importStart = performance.now();
    let imported;
    let importAcceptedMs = null;
    if (asyncImport) {
      const { createAsyncImportService } = require('../src/production/async-import.service');
      const actor = randomUUID();
      await database.query("INSERT INTO app_users (id,email,password_hash,display_name,role) VALUES ($1,$2,'test','Load importer','platform_admin')", [actor, `${actor}@example.com`]);
      const imports = createAsyncImportService({ database, productSync: service, environment: { V2_SECRET_ENCRYPTION_KEY: randomBytes(32).toString('base64') } });
      const acceptedAt = performance.now();
      const job = await imports.enqueue({ companyId: companies[0].id, storeId: companies[0].stores[0], requestedBy: actor, filename: 'load.csv', buffer: Buffer.from(csv), commit: true, sync: true, idempotencyKey: 'load-async-import', correlationId: 'load-import' });
      importAcceptedMs = Number((performance.now() - acceptedAt).toFixed(2));
      assert.equal(job.status, 'queued');
      await imports.processBatch();
      const completed = await imports.get(companies[0].id, job.id);
      assert.equal(completed.status, 'completed', JSON.stringify(completed));
      assert.equal(completed.processedRows, rows.length);
      imported = completed.summary;
    } else imported = await service.importProductsFile({ companyId: companies[0].id, storeId: companies[0].stores[0], buffer: Buffer.from(csv), commit: true, sync: true, correlationId: 'load-import' });
    const importMs = Number((performance.now() - importStart).toFixed(2));
    assert.equal(imported.errors, 0);
    assert.equal(imported.providerSync.queued, rows.length * 2);
    const importedDrainMs = await drain();
    assert.equal((await database.query("SELECT 1 FROM esl_product_sync_jobs WHERE status <> 'synced'")).rowCount, 0);
    assert.equal(unexpectedErrors, 0);
    const actual = (await database.query('SELECT product_id,connection_id FROM esl_product_sync_jobs WHERE product_id IN (SELECT id FROM products WHERE price = 2)')).rows;
    for (const job of actual) assert.equal(calls.get(`${job.connection_id}:${job.product_id}`), 2);
    const app = express();
    app.use(express.json());
    app.use('/api/v2', createDemoRouter({ database, registry, productSync: service, mode: 'production',
      authenticate: createAuthenticationMiddleware({ jwtSecret, database }), authorizeAdmin: requireRoles('platform_admin'), authorizeCustomer: requireRoles('customer') }));
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}/api/v2/customer`;
    const httpTimes = [];
    let remaining = requests;
    await Promise.all(Array.from({ length: 8 }, async (_unused, worker) => {
      const company = companies[worker % companies.length];
      while (remaining-- > 0) {
        const start = performance.now();
        const response = await fetch(`${base}/product-sync`, { headers: { authorization: `Bearer ${company.token}` } });
        assert.equal(response.status, 200);
        const summary = await response.json();
        assert.equal(summary.total, productsPerCompany * 2);
        assert.equal(summary.synced, productsPerCompany * 2);
        httpTimes.push(performance.now() - start);
      }
    }));
    const workspaceStart = performance.now();
    const workspaceResponse = await fetch(`${base}/workspace`, { headers: { authorization: `Bearer ${companies[0].token}` } });
    assert.equal(workspaceResponse.status, 200);
    const workspaceText = await workspaceResponse.text();
    const workspace = JSON.parse(workspaceText);
    assert.equal(workspace.company.id, companies[0].id);
    assert.equal(workspace.products.length, 50);
    assert.equal(workspace.labels.length, 50);
    assert.equal(workspace.counts.products, productsPerCompany);
    assert.equal(workspace.counts.labels, productsPerCompany * 2);
    assert.ok(Buffer.byteLength(workspaceText) < 150000);
    const report = {
      date: new Date().toISOString(), scope: 'Disposable PostgreSQL and two in-memory provider doubles; no RDS or physical vendors',
      companies: companyCount, stores: companyCount * storeCount, connections: accounts.size, providerDrivers: adapters.length,
      catalogProducts: productsPerCompany * companyCount, labels: expectedJobs, workers, queuedDestinations: expectedJobs,
      seededMs: Number(seededMs.toFixed(2)), firstDrainMs, recoveryMs, importedRows: rows.length, importMode: asyncImport ? 'async-job' : 'synchronous-core', importAcceptedMs, importMs, importedDrainMs,
      providerFailuresInjected: providerFailures, unexpectedErrors, published, refreshed, finalSynced: firstSummary.synced,
      jobsPerSecond: Number((jobTimes.length / ((firstDrainMs + recoveryMs + importedDrainMs) / 1000)).toFixed(2)),
      jobLatencyMs: { p50: percentile(jobTimes, .50), p95: percentile(jobTimes, .95), p99: percentile(jobTimes, .99) },
      http: { requests: httpTimes.length, concurrency: 8, p95Ms: percentile(httpTimes, .95), p99Ms: percentile(httpTimes, .99) },
      workspace: { ms: Number((performance.now() - workspaceStart).toFixed(2)), bytes: Buffer.byteLength(workspaceText) },
      maxRssMiB: Number((process.resourceUsage().maxRSS / 1024).toFixed(2)), eventLoopP99Ms: Number((lag.percentile(99) / 1e6).toFixed(2)),
      elapsedMs: Number((performance.now() - started).toFixed(2)), routingAssertions: 'passed',
    };
    assert.ok(report.jobLatencyMs.p95 <= integer('max-job-p95-ms', 5000, 1, 60000));
    assert.ok(report.http.p95Ms <= integer('max-http-p95-ms', 5000, 1, 60000));
    const output = option('report', '');
    if (output) await fs.writeFile(path.resolve(output), `${JSON.stringify(report, null, 2)}\n`);
    console.log(JSON.stringify(report, null, 2));
  } finally {
    lag.disable();
    if (server) await new Promise((resolve) => server.close(resolve));
    await database.end();
    await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    await admin.end();
  }
}

main().catch((error) => { console.error('Multiprovider load test failed:', error.message); process.exitCode = 1; });