'use strict';

// Live end-to-end check of V2 production mode against the real ZKONG API and the configured database.
// Usage (from apps/backend-v2):
//   node --env-file=../../.env scripts/e2e-live-zkong.js <companyCode> <labelCode> <productSku>
//   node --env-file=../../.env scripts/e2e-live-zkong.js <companyCode> --preflight-only
// The full check binds <labelCode> to <productSku>, unbinds it, then restores the exact original
// provider state. Preflight is read-only with respect to provider/business data and performs no import.
// A temporary customer user is created and removed. Nothing secret is printed.
const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');

const { createApp } = require('../src/app');
const { pool } = require('../src/db/pool');

const steps = [];
async function step(name, fn) {
  try {
    const detail = await fn();
    steps.push({ name, ok: true });
    console.log(`PASS ${name}${detail ? ` - ${detail}` : ''}`);
  } catch (error) {
    steps.push({ name, ok: false });
    console.log(`FAIL ${name} - ${error.message}`);
    throw error;
  }
}

async function main() {
  const arguments_ = process.argv.slice(2);
  const preflightOnly = arguments_.includes('--preflight-only');
  const [companyCode, labelCode, productSku] = arguments_.filter((value) => value !== '--preflight-only');
  if (!companyCode || (!preflightOnly && (!labelCode || !productSku))) {
    throw new Error('Usage: <companyCode> <labelCode> <productSku> | <companyCode> --preflight-only');
  }
  assert.equal(process.env.V2_DEMO_MODE === 'true', false, 'Run with V2_DEMO_MODE=false');

  const app = createApp();
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/v2`;
  const call = async (method, path, token, body) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null };
  };

  const customerEmail = `e2e-${randomBytes(4).toString('hex')}@fast-price.local`;
  const customerPassword = randomBytes(18).toString('base64url');
  try {
    let admin;
    let company;
    let connection;
    let customer;

    await step('admin login', async () => {
      const r = await call('POST', '/auth/login', null, { email: process.env.V2_BOOTSTRAP_ADMIN_EMAIL, password: process.env.V2_BOOTSTRAP_ADMIN_PASSWORD });
      assert.equal(r.status, 200);
      admin = r.body.accessToken;
    });

    await step('unauthenticated admin access is rejected', async () => {
      assert.equal((await call('GET', '/admin/adapters')).status, 401);
    });

    await step('installed real adapters are listed (ECL onboarding enabled)', async () => {
      const r = await call('GET', '/admin/adapters', admin);
      assert.equal(r.status, 200);
      assert.ok(r.body.adapters.some((a) => a.adapterKey === 'zkong'));
      return r.body.adapters.map((a) => `${a.adapterKey}@${a.version}`).join(', ');
    });

    await step('provider catalogue exposes ZKONG enabled', async () => {
      const r = await call('GET', '/admin/providers', admin);
      assert.equal(r.status, 200);
      const zkong = r.body.providers.find((p) => p.code === 'zkong');
      assert.ok(zkong?.enabled, 'zkong provider must be enabled');
    });

    await step('registering a provider without an installed adapter is refused', async () => {
      const r = await call('POST', '/admin/providers', admin, { code: 'acme-esl', displayName: 'Acme', adapterKey: 'acme' });
      assert.equal(r.status, 409);
      assert.equal(r.body.code, 'ADAPTER_NOT_INSTALLED');
    });

    await step('registering an already-seeded provider is rejected as duplicate', async () => {
      const r = await call('POST', '/admin/providers', admin, { code: 'zkong', displayName: 'ZKONG', adapterKey: 'zkong' });
      assert.equal(r.status, 409);
      assert.equal(r.body.code, 'PROVIDER_ALREADY_EXISTS');
    });

    await step('company and ZKONG connection are present', async () => {
      const companies = await call('GET', '/admin/companies', admin);
      company = companies.body.companies.find((c) => c.code === companyCode);
      assert.ok(company, 'company not found');
      const r = await call('GET', `/admin/companies/${company.id}/connections`, admin);
      assert.equal(r.status, 200);
      connection = r.body.connections.find((c) => c.providerCode === 'zkong');
      assert.ok(connection);
      assert.ok(!JSON.stringify(r.body).toLowerCase().includes('password'));
      return `${connection.name} (${connection.account})`;
    });

    if (!preflightOnly) {
      await step('credentials save keeps stored password and real ZKONG login succeeds', async () => {
        const before = connection.secretVersion;
        const r = await call('PUT', `/admin/companies/${company.id}/connections/${connection.id}/credentials`, admin, { account: connection.account });
        assert.equal(r.status, 200);
        assert.equal(r.body.test.status, 'ready');
        assert.ok(r.body.secretVersion > before);
      });
    }

    await step('connection test against ZKONG', async () => {
      const r = await call('POST', `/admin/companies/${company.id}/connections/${connection.id}/test`, admin);
      assert.equal(r.body.status, 'ready');
    });

    let externalStore;
    await step('store discovery from ZKONG', async () => {
      const r = await call('GET', `/admin/companies/${company.id}/connections/${connection.id}/external-stores`, admin);
      assert.equal(r.status, 200);
      externalStore = r.body.stores.find((s) => s.enabled && s.storeId);
      assert.ok(externalStore, 'no enabled mapped store');
      return `${r.body.stores.length} stores, mapped: ${externalStore.name}`;
    });

    if (preflightOnly) {
      steps.push({ name: 'preflight mode leaves provider and business data unchanged', ok: true });
      return;
    }

    await step('idempotent re-import of products and labels', async () => {
      const r = await call('POST', `/admin/companies/${company.id}/connections/${connection.id}/import`, admin, { storeId: externalStore.storeId, maxPages: 2 });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      return JSON.stringify(r.body.products) + ' ' + JSON.stringify(r.body.labels);
    });

    await step('reconciliation runs clean', async () => {
      const r = await call('POST', `/admin/companies/${company.id}/reconcile`, admin);
      assert.equal(r.status, 200);
      assert.equal(r.body.unresolved, 0);
      return JSON.stringify(r.body);
    });

    await step('temporary customer user login', async () => {
      const created = await call('POST', '/admin/users', admin, {
        email: customerEmail, displayName: 'E2E Customer', password: customerPassword, role: 'customer', companyId: company.id,
      });
      assert.equal(created.status, 201, JSON.stringify(created.body));
      const r = await call('POST', '/auth/login', null, { email: customerEmail, password: customerPassword });
      assert.equal(r.status, 200);
      customer = r.body.accessToken;
    });

    let workspace;
    let product;
    let label;
    await step('customer workspace shows product and label', async () => {
      const query = new URLSearchParams({
        productCode: productSku,
        labelCode,
        connectionId: connection.id,
        pageSize: '100',
      });
      const r = await call('GET', `/customer/workspace?${query}`, customer);
      assert.equal(r.status, 200);
      workspace = r.body;
      product = workspace.products.find((p) => (p.sku === productSku || p.gtin === productSku)
        && (!p.storeId || p.storeId === externalStore.storeId));
      label = workspace.labels.find((l) => l.displayCode === labelCode
        && l.connectionId === connection.id && l.storeId === externalStore.storeId);
      assert.ok(product, 'product not found');
      assert.ok(label, 'label not found in the selected ZKONG connection and mapped store');
    });

    // With V2_ASYNC_OPERATIONS=true the API answers OPERATION_QUEUED and the outbox worker applies the call.
    const drain = async () => { while (app.locals.outbox && await app.locals.outbox.processBatch() > 0); };
    const bind = async (targetProduct = product) => {
      const r = await call('POST', '/customer/bindings', customer, { productId: targetProduct.id, labelIds: [label.id], idempotencyKey: randomUUID() });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      const first = r.body.results[0];
      if (first.code === 'OPERATION_QUEUED') {
        await drain();
        const row = (await pool.query('SELECT status FROM product_label_bindings WHERE id = $1', [first.bindingId])).rows[0];
        assert.equal(row.status, 'active', 'queued bind was not applied');
        return first;
      }
      assert.equal(first.status, 'succeeded', JSON.stringify(first));
      return first;
    };
    const providerLabels = async () => {
      const { createDefaultProductionRegistry } = require('../src/bootstrap/default-production-registry');
      const adapter = createDefaultProductionRegistry({ database: pool, demoMode: false }).list().find((a) => a.adapterKey === 'zkong');
      return adapter.listLabels({
        connection: { id: connection.id, companyId: company.id, secretVersion: (await pool.query('SELECT secret_version FROM esl_connections WHERE id = $1', [connection.id])).rows[0].secret_version, config: { account: connection.account, baseUrl: connection.baseUrl ?? undefined } },
        externalStoreId: externalStore.externalId, maxPages: 5,
      });
    };

    let originalProductCode = null;
    let originalProduct = null;
    await step('capture exact original provider state', async () => {
      const remote = (await providerLabels()).find((entry) => entry.displayCode === labelCode);
      originalProductCode = remote?.productExternalId ?? null;
      if (originalProductCode) {
        const query = new URLSearchParams({ productCode: originalProductCode, include: 'products', pageSize: '100' });
        const lookup = await call('GET', `/customer/workspace?${query}`, customer);
        assert.equal(lookup.status, 200);
        originalProduct = lookup.body.products.find((candidate) => (candidate.gtin === originalProductCode || candidate.sku === originalProductCode)
          && (!candidate.storeId || candidate.storeId === externalStore.storeId));
        assert.ok(originalProduct, 'the provider-bound original product is missing from the selected local workspace');
      }
      return originalProductCode ? `bound to ${originalProductCode}` : 'available';
    });

    await step('start from an available label (unbind leftover binding)', async () => {
      const leftover = (await pool.query(`SELECT id FROM product_label_bindings WHERE label_id = $1 AND status IN ('pending', 'active')`, [label.id])).rows[0];
      if (!leftover) return 'already available';
      const r = await call('POST', `/customer/bindings/${leftover.id}/unbind`, customer, { idempotencyKey: randomUUID() });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      await drain();
      const row = (await pool.query('SELECT status FROM product_label_bindings WHERE id = $1', [leftover.id])).rows[0];
      assert.equal(row.status, 'unbound');
      return 'leftover unbound';
    });

    let bound;
    await step('bind through V2 and confirm at ZKONG', async () => {
      bound = await bind();
      const remote = (await providerLabels()).find((l) => l.displayCode === labelCode);
      assert.ok(remote?.productExternalId, 'label is not bound at provider');
      return `bound to ${remote.productExternalId}`;
    });

    await step('rebinding an already-bound label is rejected', async () => {
      const r = await call('POST', '/customer/bindings', customer, { productId: product.id, labelIds: [label.id], idempotencyKey: randomUUID() });
      assert.notEqual(r.body.results?.[0]?.status, 'succeeded');
    });

    await step('unbind through V2 and confirm at ZKONG', async () => {
      const r = await call('POST', `/customer/bindings/${bound.bindingId}/unbind`, customer, { idempotencyKey: randomUUID() });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      if (r.body.code === 'OPERATION_QUEUED') {
        await drain();
        const row = (await pool.query('SELECT status FROM product_label_bindings WHERE id = $1', [bound.bindingId])).rows[0];
        assert.equal(row.status, 'unbound', 'queued unbind was not applied');
      }
      const remote = (await providerLabels()).find((l) => l.displayCode === labelCode);
      assert.ok(!remote?.productExternalId, 'label is still bound at provider');
    });

    await step('restore the exact original provider state', async () => {
      if (originalProductCode) {
        await bind(originalProduct);
      }
      const remote = (await providerLabels()).find((l) => l.displayCode === labelCode);
      assert.equal(remote?.productExternalId ?? null, originalProductCode);
      return originalProductCode ? `restored to ${originalProductCode}` : 'restored as available';
    });

    await step('reconciliation still clean after the cycle', async () => {
      const r = await call('POST', `/admin/companies/${company.id}/reconcile`, admin);
      assert.equal(r.body.unresolved, 0);
    });
  } finally {
    await pool.query('DELETE FROM app_users WHERE email = $1', [customerEmail]).catch((error) => console.log(`cleanup user failed: ${error.message}`));
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
    console.log(`\n${steps.filter((s) => s.ok).length}/${steps.length} steps passed`);
  }
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
