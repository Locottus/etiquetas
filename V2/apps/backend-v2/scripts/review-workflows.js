'use strict';

const { randomBytes, randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');

async function main() {
  const url = process.env.V2_REVIEW_DATABASE_URL;
  if (!url || !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname)) throw new Error('Review requires disposable loopback PostgreSQL.');
  const schema = `review_workflows_${randomBytes(6).toString('hex')}`;
  delete process.env.V2_DB_HOST;
  delete process.env.V2_DB_SSL_CA;
  Object.assign(process.env, { DATABASE_URL: url, V2_DB_SCHEMA: schema, V2_DB_SSL_MODE: 'disable', V2_DEMO_MODE: 'false',
    V2_EMAIL_ENABLED: 'false', V2_JWT_SECRET: randomBytes(48).toString('hex'), V2_SECRET_ENCRYPTION_KEY: randomBytes(32).toString('base64') });
  const admin = new Pool({ connectionString: url });
  await admin.query(`CREATE SCHEMA ${schema}`);
  const { pool } = require('../src/db/pool');
  const directory = path.resolve(__dirname, '../../../infrastructure/db');
  await pool.query(await fs.readFile(path.join(directory, 'fast-price-v2.schema.sql'), 'utf8'));
  for (const file of (await fs.readdir(path.join(directory, 'migrations'))).sort()) {
    if (file !== '003_add_v2_authentication.sql') await pool.query(await fs.readFile(path.join(directory, 'migrations', file), 'utf8'));
  }
  const companyId = randomUUID(), storeId = randomUUID(), providerId = randomUUID(), connectionId = randomUUID();
  const password = 'Review-only-2026!';
  const hash = await bcrypt.hash(password, 10);
  await pool.query("INSERT INTO companies(id,code,name) VALUES($1,'REVIEW','Review Market')", [companyId]);
  await pool.query("INSERT INTO stores(id,company_id,code,name) VALUES($1,$2,'S1','Review Central')", [storeId, companyId]);
  for (const role of ['platform_admin', 'customer']) await pool.query('INSERT INTO app_users(id,email,password_hash,display_name,role,company_id) VALUES($1,$2,$3,$4,$5,$6)',
    [randomUUID(), `${role === 'customer' ? 'customer' : 'admin'}@review.invalid`, hash, `Review ${role}`, role, role === 'customer' ? companyId : null]);
  const remote = new Map();
  const adapter = { adapterKey: 'review-only', version: 'review', simulated: false, productPublicationIdempotent: true,
    capabilities: { products: true, bindings: true, unbinding: true, authentication: true, preflight: true },
    configSchema: { type: 'object', additionalProperties: false }, secretSchema: { type: 'object', additionalProperties: false },
    externalProductId: (product) => product.gtin || product.sku,
    testConnection: async () => ({ status: 'ready' }),
    listStores: async () => [{ externalId: 'review-store', code: 'S1', name: 'Review Central' }],
    publishProduct: async ({ product }) => ({ externalId: product.gtin || product.sku }),
    refreshLabels: async ({ labels }) => ({ refreshed: labels.length }),
    bindLabel: async ({ label, product }) => { remote.set(label.displayCode, product.gtin || product.sku); return { status: 'bound', externalOperationId: randomUUID() }; },
    unbindLabel: async ({ label }) => { remote.delete(label.displayCode); return { status: 'unbound', externalOperationId: randomUUID() }; },
    listLabels: async () => [...remote].map(([displayCode, productExternalId]) => ({ displayCode, productExternalId })),
  };
  await pool.query("INSERT INTO esl_providers(id,code,display_name,adapter_key,adapter_version,config_schema,capabilities) VALUES($1,'review-only','Review driver (no hardware)','review-only','review','{}',$2)", [providerId, JSON.stringify(adapter.capabilities)]);
  await pool.query("INSERT INTO esl_connections(id,company_id,provider_id,name,status) VALUES($1,$2,$3,'Review network','active')", [connectionId, companyId, providerId]);
  await pool.query("INSERT INTO esl_store_mappings(id,company_id,connection_id,store_id,external_id) VALUES($1,$2,$3,$4,'review-store')", [randomUUID(), companyId, connectionId, storeId]);
  await pool.query("INSERT INTO products(id,company_id,store_id,sku,gtin,title,price,currency) SELECT gen_random_uuid(),$1,$2,'P'||n,'G'||n,'Review Product '||LPAD(n::text,3,'0'),1,'USD' FROM generate_series(1,75) n", [companyId, storeId]);
  await pool.query("INSERT INTO labels(id,company_id,connection_id,store_id,display_code,status) SELECT gen_random_uuid(),$1,$2,$3,'TAG'||LPAD(n::text,3,'0'),'available' FROM generate_series(1,75) n", [companyId, connectionId, storeId]);
  const { createApp } = require('../src/app');
  const { assertRuntimeSchema } = require('../src/db/schema-health');
  const app = createApp({ database: pool, demoMode: false, productionRegistry: { list: () => [adapter], resolve: () => adapter } });
  await assertRuntimeSchema(pool);
  const monitor = app.locals.operational;
  const workers = [['imports', app.locals.imports], ['productSync', app.locals.productSync], ['resources', app.locals.resourceAssignments]];
  for (const [name] of workers) monitor.register(name, 1000);
  await monitor.beatAll();
  const timer = setInterval(() => { for (const [name, service] of workers) void monitor.run(name, () => service.processBatch()).catch((error) => console.error('Review worker:', error.code)); }, 1000);
  const heartbeat = setInterval(() => { void monitor.beatAll(); }, 20000);
  const port = Number(process.env.V2_REVIEW_PORT || 5006);
  const server = app.listen(port, '127.0.0.1', () => console.log(`Isolated review API http://127.0.0.1:${port}; schema=${schema}; accounts admin@review.invalid / customer@review.invalid; disposable password=${password}; no external vendors.`));
  const shutdown = async () => {
    clearInterval(timer); clearInterval(heartbeat);
    await new Promise((resolve) => server.close(resolve));
    await require('../src/db/prisma').getPrisma().$disconnect();
    await pool.end();
    await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    await admin.end();
    process.exit(0);
  };
  process.once('SIGINT', shutdown); process.once('SIGTERM', shutdown);
}

main().catch((error) => { console.error('Review startup failed:', error.message); process.exitCode = 1; });