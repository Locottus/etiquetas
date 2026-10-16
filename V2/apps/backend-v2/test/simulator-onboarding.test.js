'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { createDemoRouter } = require('../src/demo/demo.routes');
const { createDemoProviderRegistry } = require('../src/adapters/simulated-providers');

const companyId = '10000000-0000-4000-8000-000000000001';
const storeId = '20000000-0000-4000-8000-000000000001';
const seededProviderId = '00000000-0000-4000-8000-000000000001';

function fakeDatabase() {
  const registry = createDemoProviderRegistry();
  const state = {
    providers: [{ id: seededProviderId, adapterKey: 'zkong', enabled: true, code: 'zkong' }],
    connections: [], mappings: [], labels: [], identities: [], queries: [],
  };
  let backup;
  const rows = (entries) => ({ rows: structuredClone(entries), rowCount: entries.length });
  const unique = () => { const error = new Error('Unique violation'); error.code = '23505'; throw error; };
  const database = {
    async connect() { return { query: database.query, release() {} }; },
    async query(sql, p = []) {
      state.queries.push(sql);
      if (sql === 'BEGIN') {
        backup = structuredClone({ providers: state.providers, connections: state.connections,
          mappings: state.mappings, labels: state.labels, identities: state.identities });
        return rows([]);
      }
      if (sql === 'ROLLBACK') { Object.assign(state, backup); return rows([]); }
      if (sql === 'COMMIT' || sql.includes('pg_advisory_xact_lock')) return rows([]);
      if (sql.includes('INSERT INTO esl_providers')) {
        if (state.providers.some((provider) => provider.code === p[1] || provider.adapterKey === p[3])) unique();
        assert.equal(p[4], registry.resolve(p[3]).version);
        assert.deepEqual(JSON.parse(p[7]), registry.resolve(p[3]).capabilities);
        assert.equal(JSON.parse(p[6]).additionalProperties, false);
        const provider = { id: p[0], code: p[1], displayName: p[2], adapterKey: p[3], adapterVersion: p[4], enabled: true, capabilities: JSON.parse(p[7]) };
        state.providers.push(provider);
        return rows([provider]);
      }
      if (sql.includes('SELECT store.id::text')) {
        assert.equal(p[0], 'V2-DEMO-MULTIPROVIDER');
        return rows([{ id: storeId, code: 'DEMO-01', name: 'Demo store' }]);
      }
      if (sql.includes('FOR SHARE OF company, store, provider')) {
        assert.equal(p[0], 'V2-DEMO-MULTIPROVIDER');
        const provider = state.providers.find((entry) => entry.id === p[2] && entry.enabled);
        return rows(provider && p[1] === storeId ? [{ companyId, adapterKey: provider.adapterKey }] : []);
      }
      if (sql.includes('SELECT id FROM esl_connections')) {
        return rows(state.connections.filter((entry) => entry.companyId === p[0] && entry.name.toLowerCase() === p[1].toLowerCase()));
      }
      if (sql.includes('INSERT INTO esl_connections')) {
        state.connections.push({ id: p[0], companyId: p[1], providerId: p[2], name: p[3], config: JSON.parse(p[4]), status: 'active' });
        return rows([]);
      }
      if (sql.includes('INSERT INTO esl_store_mappings')) {
        if (state.failMapping) throw new Error('Store mapping persistence failed');
        state.mappings.push({ companyId: p[1], connectionId: p[2], storeId: p[3], externalStoreId: p[4] });
        return rows([]);
      }
      if (sql.includes('FOR SHARE OF company, connection, provider, store, mapping')) {
        assert.equal(p[0], 'V2-DEMO-MULTIPROVIDER');
        assert.match(sql, /mapping\.status = 'active'/);
        const connection = state.connections.find((entry) => entry.id === p[1] && entry.status === 'active');
        const provider = state.providers.find((entry) => entry.id === connection?.providerId && entry.enabled);
        const mapping = state.mappings.find((entry) => entry.connectionId === p[1] && entry.storeId === p[2]);
        return rows(provider && mapping ? [{ companyId, adapterKey: provider.adapterKey, externalStoreId: mapping.externalStoreId }] : []);
      }
      if (sql.includes('INSERT INTO labels')) {
        if (state.labels.some((label) => label.connectionId === p[2] && label.displayCode === p[4])) unique();
        state.labels.push({ id: p[0], companyId: p[1], connectionId: p[2], storeId: p[3], displayCode: p[4], status: 'available' });
        return rows([]);
      }
      if (sql.includes('INSERT INTO esl_resource_mappings')) {
        if (state.failIdentity) throw new Error('Label identity persistence failed');
        if (state.identities.some((entry) => entry.connectionId === p[2] &&
            (entry.localId === p[3] || (entry.externalId === p[4] && entry.externalStoreId === p[5])))) unique();
        state.identities.push({ companyId: p[1], connectionId: p[2], localId: p[3], externalId: p[4], externalStoreId: p[5] });
        return rows([]);
      }
      if (sql.includes('FROM labels AS label') && sql.includes('FOR UPDATE OF label')) {
        const label = state.labels.find((entry) => entry.id === p[0]);
        const allowed = !sql.includes('company.code = $2') || (label?.companyId === companyId && !state.companyInactive);
        return rows(label && allowed ? [{ ...label, currentConnectionId: label.connectionId, companyCode: 'V2-DEMO-MULTIPROVIDER' }] : []);
      }
      if (sql.includes('SELECT 1 FROM product_label_bindings')) return rows(state.hasBinding ? [{ id: 'reserved' }] : []);
      if (sql.includes('SELECT provider.adapter_key AS "adapterKey", mapping.external_id')) {
        assert.match(sql, /mapping\.status = 'active'/);
        const connection = state.connections.find((entry) => entry.id === p[0] && entry.companyId === p[1] && entry.status === 'active');
        const provider = state.providers.find((entry) => entry.id === connection?.providerId && entry.enabled);
        const mapping = state.mappings.find((entry) => entry.connectionId === p[0] && entry.storeId === p[2] && entry.status !== 'inactive');
        return rows(connection && provider && mapping ? [{ adapterKey: provider.adapterKey, externalStoreId: mapping.externalStoreId }] : []);
      }
      if (sql.includes('SELECT id FROM labels WHERE company_id')) {
        return rows(state.labels.filter((entry) => entry.companyId === p[0] && entry.connectionId === p[1] && entry.displayCode === p[2] && entry.id !== p[3]));
      }
      if (sql.includes('SELECT external_id AS "externalId", external_store_id')) {
        return rows(state.identities.filter((entry) => entry.companyId === p[0] && entry.connectionId === p[1] && entry.localId === p[2]));
      }
      if (sql.includes('INSERT INTO esl_connection_audit_logs')) {
        if (state.failAudit) throw new Error('Audit persistence failed');
        return rows([]);
      }
      if (sql.includes('UPDATE labels SET connection_id')) {
        const label = state.labels.find((entry) => entry.id === p[0]);
        if (state.labels.some((entry) => entry.id !== label.id && entry.connectionId === p[1] && entry.displayCode === label.displayCode)) unique();
        label.connectionId = p[1];
        return rows([]);
      }
      if (sql.includes('SELECT connection.id::text, connection.status, provider.active')) {
        const connection = state.connections.find((entry) => entry.id === p[0] && entry.companyId === p[1]);
        const provider = state.providers.find((entry) => entry.id === connection?.providerId);
        return rows(connection ? [{ id: connection.id, status: connection.status, active: provider.enabled, adapter_key: provider.adapterKey }] : []);
      }
      if (sql.includes('SELECT identity.external_id')) {
        assert.match(sql, /identity\.local_id = \$3::uuid AND identity\.resource_type = 'label'/);
        assert.match(sql, /mapping\.status = 'active'/);
        return rows(state.identities.filter((entry) => entry.companyId === p[0] && entry.connectionId === p[1] && entry.localId === p[2]));
      }
      throw new Error(`Unexpected onboarding test SQL: ${sql}`);
    },
  };
  return { database, state, registry };
}

async function server(run) {
  const { database, state, registry } = fakeDatabase();
  const app = express();
  app.use(express.json());
  app.use('/api/v2', createDemoRouter({
    database, registry,
    authenticate(request, response, next) { request.auth = { role: 'platform_admin' }; next(); },
    authorizeAdmin(request, response, next) { next(); },
    authorizeCustomer(request, response, next) { next(); },
  }));
  app.use((error, request, response, next) => {
    response.status(500).json({ message: error.message });
  });
  const listening = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => listening.once('listening', resolve));
  const call = async (path, body, method = 'POST') => {
    const response = await fetch(`http://127.0.0.1:${listening.address().port}/api/v2${path}`, {
      method, headers: { 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json(), type: response.headers.get('content-type') };
  };
  try { await run({ call, state, registry }); } finally {
    await new Promise((resolve) => listening.close(resolve));
  }
}

test('installed descriptors and active demo stores are discoverable without browser secrets', async () => {
  await server(async ({ call }) => {
    const adapters = await call('/admin/adapters', undefined, 'GET');
    assert.equal(adapters.status, 200);
    assert.deepEqual(Object.keys(adapters.body.adapters[0]).sort(), ['adapterKey', 'capabilities', 'simulated', 'version']);
    assert.ok(adapters.body.adapters.some((entry) => entry.adapterKey === 'generic-simulator'));
    const stores = await call('/admin/stores', undefined, 'GET');
    assert.equal(stores.body.stores[0].id, storeId);
  });
});

test('provider creation derives trusted descriptor fields and rejects invalid/duplicate providers', async () => {
  await server(async ({ call, registry }) => {
    const body = { code: 'new-provider', displayName: 'New simulator', adapterKey: 'generic-simulator',
      capabilities: { bindings: false }, adapterVersion: 'forged', secret: 'ignored' };
    const created = await call('/admin/providers', body);
    assert.equal(created.status, 201);
    assert.deepEqual(created.body.capabilities, registry.resolve('generic-simulator').capabilities);
    assert.equal(created.body.adapterVersion, '1.0.0-simulator');
    assert.equal(created.body.simulated, true);
    assert.equal('secret' in created.body, false);
    assert.equal((await call('/admin/providers', body)).status, 409);
    for (const change of [{ code: 'INVALID' }, { adapterKey: 'not-installed' }, { displayName: '' }]) {
      const invalid = await call('/admin/providers', { ...body, ...change });
      assert.equal(invalid.status, 400);
      assert.match(invalid.type, /application\/problem\+json/);
    }
  });
});

test('multiple accounts create active simulator connections and store mappings atomically; duplicate names conflict', async () => {
  await server(async ({ call, state }) => {
    const body = { providerId: seededProviderId, name: 'Account one', storeId, externalStoreId: 'FIRST' };
    const first = await call('/admin/connections', body);
    assert.equal(first.status, 201);
    assert.equal(first.body.simulationProfile, 'SIMULATED');
    assert.equal(state.mappings[0].connectionId, first.body.id);
    assert.equal(state.connections[0].config.simulation, true);
    assert.equal((await call('/admin/connections', { ...body, name: 'Account two', externalStoreId: 'SECOND' })).status, 201);
    assert.equal((await call('/admin/connections', { ...body, name: 'ACCOUNT ONE' })).status, 409);
    assert.equal(state.connections.length, 2);
    assert.equal(state.mappings.length, 2);
    assert.equal((await call('/admin/connections', { ...body, storeId: seededProviderId })).status, 400);
    state.providers[0].enabled = false;
    assert.equal((await call('/admin/connections', { ...body, name: 'Disabled provider' })).status, 400);
    assert.equal(state.connections.length, 2);
  });
});

test('a failed mapping or identity insert rolls back its connection or label', async () => {
  await server(async ({ call, state }) => {
    const body = { providerId: seededProviderId, name: 'Atomic account', storeId, externalStoreId: 'STORE' };
    state.failMapping = true;
    assert.equal((await call('/admin/connections', body)).status, 500);
    assert.equal(state.connections.length, 0);
    assert.equal(state.mappings.length, 0);
    state.failMapping = false;
    const connection = (await call('/admin/connections', body)).body;
    state.failIdentity = true;
    assert.equal((await call('/admin/labels', { connectionId: connection.id, storeId, displayCode: 'NEW' })).status, 500);
    assert.equal(state.labels.length, 0);
    assert.equal(state.identities.length, 0);
  });
});

test('inventory enrollment is connection-scoped and reassignment requires target label identity, not display code', async () => {
  await server(async ({ call, state }) => {
    const account = async (name) => (await call('/admin/connections', {
      providerId: seededProviderId, name, storeId, externalStoreId: name,
    })).body;
    const first = await account('First');
    const second = await account('Second');
    const label = await call('/admin/labels', { connectionId: first.id, storeId, displayCode: 'SHARED-CODE' });
    assert.equal(label.status, 201);
    assert.equal(state.identities[0].localId, label.body.id);
    assert.equal((await call('/admin/labels', { connectionId: first.id, storeId, displayCode: 'SHARED-CODE' })).status, 409);
    assert.equal((await call('/admin/labels', { connectionId: second.id, storeId, displayCode: 'SHARED-CODE' })).status, 201);
    assert.equal(state.labels.length, 2);
    const reassigned = await call(`/admin/labels/${label.body.id}/connection`, { connectionId: second.id });
    assert.equal(reassigned.status, 409);
    assert.equal(reassigned.body.code, 'LABEL_IDENTITY_MAPPING_MISSING');
    assert.equal(state.labels[0].connectionId, first.id);
    assert.equal((await call('/admin/labels', { connectionId: first.id, storeId: seededProviderId, displayCode: 'OTHER' })).status, 400);
    assert.equal((await call('/admin/labels', { connectionId: 'invalid', storeId, displayCode: 'OTHER' })).status, 400);
    assert.equal((await call('/admin/providers/not-a-uuid', { active: true }, 'PATCH')).status, 400);
    assert.equal((await call('/admin/labels/not-a-uuid/connection', { connectionId: second.id })).status, 400);
  });
});

async function targetFixture(call) {
    const account = async (name) => (await call('/admin/connections', {
      providerId: seededProviderId, name, storeId, externalStoreId: name,
    })).body;
    const first = await account('Source');
    const second = await account('Target');
    const label = (await call('/admin/labels', { connectionId: first.id, storeId, displayCode: 'ORIGINAL' })).body;
    return { first, second, label, endpoint: `/admin/labels/${label.id}/enroll-target` };
  }

test('explicit target enrollment maps the original UUID without rerouting; separate reroute succeeds', async () => {
    await server(async ({ call, state }) => {
      const { first, second, label, endpoint } = await targetFixture(call);
      const body = { connectionId: second.id, externalId: 'EXPLICIT-TARGET-ID' };
      const enrolled = await call(endpoint, body);
      assert.equal(enrolled.status, 201);
      assert.deepEqual(enrolled.body, {
        labelId: label.id, connectionId: second.id, externalId: 'EXPLICIT-TARGET-ID',
        externalStoreId: 'Target', simulated: true, routingChanged: false, unchanged: false,
      });
      assert.equal(state.labels.length, 1);
      assert.equal(state.labels[0].connectionId, first.id);
      assert.equal(state.identities.find((entry) => entry.connectionId === second.id).localId, label.id);
      assert.equal((await call(endpoint, body)).body.unchanged, true);
      assert.equal(state.identities.length, 2);
      assert.equal((await call(endpoint, { ...body, externalId: 'REPLACEMENT' })).body.code, 'LABEL_IDENTITY_CONFLICT');
      const routed = await call(`/admin/labels/${label.id}/connection`, { connectionId: second.id });
      assert.equal(routed.status, 200);
      assert.equal(state.labels[0].connectionId, second.id);
      assert.equal(state.labels[0].displayCode, 'ORIGINAL');
    });
  });

test('target enrollment validates input, tenant, lifecycle, reservation and target store mapping', async () => {
    await server(async ({ call, state, registry }) => {
      registry.register({ adapterKey: 'real-test-only', version: '1.0.0', simulated: false, capabilities: {} });
      const { first, second, endpoint } = await targetFixture(call);
      const body = { connectionId: second.id, externalId: 'EXPLICIT' };
      for (const patch of [{ connectionId: 'invalid' }, { externalId: '' }, { externalId: 'x'.repeat(181) }, { externalId: null }]) {
        assert.equal((await call(endpoint, { ...body, ...patch })).status, 400);
      }
      assert.equal((await call('/admin/labels/invalid/enroll-target', body)).status, 400);
      assert.equal((await call('/admin/labels/50000000-0000-4000-8000-000000000099/enroll-target', body)).status, 404);
      assert.equal((await call(endpoint, { ...body, connectionId: first.id })).body.code, 'TARGET_CONNECTION_UNCHANGED');
      state.hasBinding = true;
      assert.equal((await call(endpoint, body)).body.code, 'LABEL_NOT_AVAILABLE');
      state.hasBinding = false;
      state.labels[0].status = 'pending';
      assert.equal((await call(endpoint, body)).body.code, 'LABEL_NOT_AVAILABLE');
      state.labels[0].status = 'available';
      for (const [collection, key, value] of [
        ['connections', 'status', 'disabled'], ['connections', 'companyId', 'other-company'],
        ['mappings', 'status', 'inactive'], ['mappings', 'storeId', seededProviderId],
        ['providers', 'enabled', false], ['providers', 'adapterKey', 'not-installed'],
        ['providers', 'adapterKey', 'real-test-only'],
      ]) {
        const index = collection === 'providers' ? 0 : 1;
        const object = state[collection][index];
        const previous = object[key];
        object[key] = value;
        assert.equal((await call(endpoint, body)).body.code, 'INVALID_SIMULATOR_CONNECTION');
        state[collection][index][key] = previous;
      }
      state.labels[0].companyId = 'other-company';
      assert.equal((await call(endpoint, body)).status, 404);
      assert.equal(state.identities.length, 1);
    });
  });

test('target enrollment rejects canonical or external identity collisions and rolls back audit failures', async () => {
    await server(async ({ call, state }) => {
      const { second, endpoint } = await targetFixture(call);
      const body = { connectionId: second.id, externalId: 'EXPLICIT' };
      await call('/admin/labels', { connectionId: second.id, storeId, displayCode: 'ORIGINAL' });
      assert.equal((await call(endpoint, body)).body.code, 'TARGET_LABEL_CONFLICT');
      state.labels.pop();
      state.identities.pop();
      state.identities.push({ companyId, connectionId: second.id, localId: 'other-label', externalId: 'EXPLICIT', externalStoreId: 'Target' });
      assert.equal((await call(endpoint, body)).status, 409);
      state.identities.pop();
      state.failAudit = true;
      assert.equal((await call(endpoint, body)).status, 500);
      assert.equal(state.identities.length, 1, 'new identity rolls back together with failed audit');
      assert.equal(state.labels[0].connectionId, state.connections[0].id);
    });
  });
