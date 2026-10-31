'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSimulatorBindingService } = require('../src/demo/simulator-bindings');
const { createDemoProviderRegistry } = require('../src/adapters/simulated-providers');

const companyId = '10000000-0000-4000-8000-000000000001';
const labelId = '50000000-0000-4000-8000-000000000001';
const productId = '30000000-0000-4000-8000-000000000001';
const connectionId = '40000000-0000-4000-8000-000000000001';
const storeId = '20000000-0000-4000-8000-000000000001';
const request = { companyId, labelId, productId, idempotencyKey: 'stable-request-key', correlationId: 'test' };

// Strict stateful fake: transactions are serialized like row-lock reservations. Unexpected SQL
// fails rather than silently succeeding; adapter spies check the durable reservation boundary.
function fixture({ label = {}, product = {}, adapter = {}, failFinalization = false, adapterKey = 'zkong' } = {}) {
  const baseAdapter = createDemoProviderRegistry().resolve(adapterKey);
  const state = {
    label: {
      id: labelId, companyId, labelStatus: 'available', displayCode: 'SHARED-CODE', storeId, connectionId,
      connectionName: 'First account', connectionStatus: 'active', adapterKey, providerEnabled: true,
      providerCapabilities: baseAdapter.capabilities, capabilityOverrides: {}, externalStoreId: 'STORE-1',
      ...label,
    },
    product: { id: productId, companyId, storeId, sku: 'SKU-1', ...product },
    bindings: [], operations: [], mappings: [], calls: [], finalized: false,
  };
  let tail = Promise.resolve();
  let committedReservations = 0;
  const database = {
    async connect() {
      let unlock;
      let backup;
      return {
        async query(sql, values = []) {
          if (sql === 'BEGIN') {
            const preceding = tail;
            tail = new Promise((resolve) => { unlock = resolve; });
            await preceding;
            backup = structuredClone({ label: state.label, bindings: state.bindings, operations: state.operations });
            return { rows: [] };
          }
          if (sql === 'COMMIT') {
            committedReservations = state.operations.length;
            unlock();
            return { rows: [] };
          }
          if (sql === 'ROLLBACK') {
            Object.assign(state, backup);
            unlock();
            return { rows: [] };
          }
          return database.query(sql, values);
        },
        release() {},
      };
    },
    async query(sql, p = []) {
      const rows = (values) => ({ rows: structuredClone(values), rowCount: values.length });
      if (sql.includes('FROM labels AS label') && sql.includes('FOR UPDATE OF label')) {
        assert.match(sql, /mapping\.status = 'active'/);
        return rows(p[0] === state.label.id && p[1] === state.label.companyId ? [state.label] : []);
      }
      if (sql.includes('FROM products WHERE')) return rows(p[0] === state.product.id && p[1] === state.product.companyId ? [state.product] : []);
      if (/SELECT status, redacted_payload(?:, normalized_code)? FROM esl_operation_logs/.test(sql)) {
        const type = sql.includes("operation_type = 'unbind'") ? 'unbind' : 'bind';
        return rows(state.operations.filter((operation) => operation.companyId === p[0] && operation.key === p[1] && operation.type === type));
      }
      if (sql.includes('SELECT id FROM product_label_bindings')) {
        return rows(state.bindings.filter((binding) => binding.labelId === p[0] && ['pending', 'active'].includes(binding.status)));
      }
      if (sql.includes('INSERT INTO product_label_bindings')) {
        assert.equal(state.bindings.some((binding) => ['active', 'pending'].includes(binding.status)), false);
        state.bindings.push({
          id: p[0], companyId: p[1], connectionId: p[2], labelId: p[3], productId: p[4],
          status: 'pending', operationId: p[5], metadata: JSON.parse(p[6]),
        });
        return rows([]);
      }
      if (sql.includes('INSERT INTO esl_operation_logs')) {
        state.operations.push({ id: p[0], companyId: p[1], connectionId: p[2], type: p[3],
          key: p[5], status: 'pending', redacted_payload: JSON.parse(p[7]) });
        return rows([]);
      }
      if (sql.includes('INSERT INTO esl_resource_mappings')) {
        assert.equal(p[2], state.label.connectionId);
        assert.equal(p[5], state.label.externalStoreId);
        state.mappings = state.mappings.filter((mapping) => !(mapping.connectionId === p[2] && mapping.productId === p[3]));
        state.mappings.push({ connectionId: p[2], productId: p[3], externalId: p[4], externalStoreId: p[5], fingerprint: JSON.parse(p[6]).fingerprint });
        return rows([]);
      }
      if (sql.includes("SELECT metadata->>'fingerprint' AS fingerprint FROM esl_resource_mappings")) {
        return rows(state.mappings.filter((mapping) => mapping.connectionId === p[0] && mapping.productId === p[1] && mapping.externalStoreId === p[2])
          .map(({ fingerprint }) => ({ fingerprint })));
      }
      if (sql.includes('SELECT id FROM labels WHERE')) return rows([{ id: state.label.id }]);
      if (sql.includes('SELECT id FROM esl_operation_logs')) return rows(state.operations.filter((operation) => operation.id === p[0] && operation.status === 'pending'));
      if (sql.includes("SET status = 'active'")) {
        if (failFinalization) throw new Error('Simulated local persistence failure');
        const binding = state.bindings.find((entry) => entry.id === p[0]);
        binding.status = 'active';
        return rows([binding]);
      }
      if (sql.includes("SET status = 'bound'")) { state.label.labelStatus = 'bound'; return rows([]); }
      if (sql.includes("SET status = 'succeeded'")) {
        state.operations.find((operation) => operation.id === p[0]).status = 'succeeded';
        return rows([]);
      }
      if (sql.includes("normalized_code = 'OPERATION_OUTCOME_UNKNOWN'")) {
        state.operations.find((operation) => operation.id === p[0]).code = 'OPERATION_OUTCOME_UNKNOWN';
        return rows([]);
      }
      if (sql.includes('FROM product_label_bindings AS binding')) {
        assert.match(sql, /connection\.id = binding\.connection_id/);
        assert.match(sql, /binding\.metadata->>'storeId'/);
        const binding = state.bindings.find((entry) => entry.id === p[0] && entry.companyId === p[1]);
        return rows(binding ? [{ ...state.label, ...binding, externalStoreId: 'STORE-1' }] : []);
      }
      if (sql.includes('SET metadata = metadata ||')) {
        Object.assign(state.bindings.find((entry) => entry.id === p[0]).metadata, JSON.parse(p[1]));
        return rows([]);
      }
      if (sql.includes("SET status = 'unbound'")) {
        const binding = state.bindings.find((entry) => entry.id === p[0]);
        assert.equal(binding.metadata.pendingUnbindId, p[1]);
        binding.status = 'unbound';
        delete binding.metadata.pendingUnbindId;
        return rows([binding]);
      }
      if (sql.includes("SET status = 'available'")) {
        assert.match(sql, /NOT EXISTS/);
        assert.match(sql, /connection_id = \$2::uuid/);
        if (!state.bindings.some((entry) => entry.labelId === p[0] && ['active', 'pending'].includes(entry.status)) &&
            state.label.connectionId === p[1]) state.label.labelStatus = 'available';
        return rows([]);
      }
      throw new Error(`Unexpected binding test SQL: ${sql}`);
    },
  };
  const spyAdapter = { ...baseAdapter,
    async publishProduct(context) {
      assert.ok(committedReservations > 0, 'reservation is committed before publishing');
      assert.ok(state.bindings.some((binding) => binding.status === 'pending'));
      state.calls.push(['publish', context]);
      return baseAdapter.publishProduct(context);
    },
    async bindLabel(context) { state.calls.push(['bind', context]); return baseAdapter.bindLabel(context); },
    async unbindLabel(context) { state.calls.push(['unbind', context]); return baseAdapter.unbindLabel(context); },
    ...adapter,
  };
  const service = createSimulatorBindingService({ database, registry: { list: () => [spyAdapter] } });
  return { service, state };
}

test('ZKONG and independent ZKONG2 driver bind the same product through their persisted destinations', async () => {
  const first = fixture({ label: { providerCode: 'zkong', providerName: 'ZKONG' } });
  const second = fixture({
    adapterKey: 'zkong2-simulator',
    label: { id: '50000000-0000-4000-8000-000000000002',
      connectionId: '40000000-0000-4000-8000-000000000002',
      externalLabelId: 'REMOTE-Z2-77', providerCode: 'zkong2', providerName: 'ZKONG2' },
  });
  const [zkong, zkong2] = await Promise.all([
    first.service.bind(request), second.service.bind({ ...request, labelId: second.state.label.id }),
  ]);
  assert.equal(zkong.status, 'succeeded');
  assert.equal(zkong2.status, 'succeeded');
  assert.notEqual(zkong.connectionId, zkong2.connectionId);
  assert.equal(first.state.bindings[0].productId, second.state.bindings[0].productId);
  assert.equal(first.state.mappings[0].productId, second.state.mappings[0].productId);
  assert.notEqual(first.state.mappings[0].externalId, second.state.mappings[0].externalId);
  assert.match(second.state.mappings[0].externalId, /^z2-item-/);
  assert.equal(second.state.mappings[0].connectionId, second.state.label.connectionId);
  const secondBind = second.state.calls.find(([type]) => type === 'bind')[1];
  assert.equal(secondBind.label.displayCode, 'REMOTE-Z2-77');
  assert.equal(secondBind.connectionId, second.state.label.connectionId);
  const replay = await second.service.bind({ ...request, labelId: second.state.label.id });
  assert.equal(replay.replayed, true);
  assert.equal(second.state.calls.length, 2);
  assert.equal((await second.service.unbind({
    companyId, bindingId: zkong2.bindingId, idempotencyKey: 'unbind-z2', correlationId: 'test',
  })).status, 'unbound');
  assert.equal(second.state.label.labelStatus, 'available');
  assert.equal(first.state.label.labelStatus, 'bound');
});

test('independent ZKONG2 driver keeps durable pending reservations after local finalization failure', async () => {
  const { service, state } = fixture({ adapterKey: 'zkong2-simulator', failFinalization: true });
  const result = await service.bind(request);
  assert.equal(result.status, 'pending');
  assert.equal(result.code, 'OPERATION_OUTCOME_UNKNOWN');
  assert.equal(state.bindings[0].status, 'pending');
  const priorCalls = state.calls.length;
  assert.equal((await service.bind(request)).replayed, true);
  assert.equal(state.calls.length, priorCalls);
});

test('bind reserves before side effects, persists routing, and replays only identical product intent', async () => {
  const { service, state } = fixture();
  const first = await service.bind(request);
  assert.equal(first.status, 'succeeded');
  assert.equal(state.bindings[0].metadata.externalStoreId, 'STORE-1');
  assert.equal(state.bindings[0].connectionId, connectionId);
  assert.equal(state.label.labelStatus, 'bound');
  const replay = await service.bind(request);
  assert.equal(replay.bindingId, first.bindingId);
  assert.equal(replay.replayed, true);
  assert.equal(state.calls.length, 2);
  const conflict = await service.bind({ ...request, productId: 'other-product' });
  assert.equal(conflict.code, 'IDEMPOTENCY_CONFLICT');
  assert.equal(state.calls.length, 2);
});

test('concurrent binds of one label reserve once, including matching-key retries', async () => {
  for (const sameKey of [true, false]) {
    let started;
    let finish;
    const waiting = new Promise((resolve) => { started = resolve; });
    const release = new Promise((resolve) => { finish = resolve; });
    const { service, state } = fixture({ adapter: { async bindLabel() {
      started();
      await release;
      return { status: 'bound' };
    } } });
    const first = service.bind(request);
    await waiting;
    const second = await service.bind({ ...request, idempotencyKey: sameKey ? request.idempotencyKey : 'other-intent-key' });
    assert.equal(second.status, sameKey ? 'pending' : 'rejected');
    assert.equal(state.bindings.length, 1);
    finish();
    assert.equal((await first).status, 'succeeded');
    assert.equal(state.calls.filter(([type]) => type === 'publish').length, 1);
  }
});

test('unknown external or local outcomes retain pending reservations and never auto-retry', async () => {
  for (const options of [
    { adapter: { async bindLabel() { throw new Error('Ambiguous timeout'); } } },
    { failFinalization: true },
  ]) {
    const { service, state } = fixture(options);
    assert.equal((await service.bind(request)).code, 'OPERATION_OUTCOME_UNKNOWN');
    assert.equal(state.bindings[0].status, 'pending');
    const callCount = state.calls.length;
    assert.equal((await service.bind(request)).status, 'pending');
    assert.equal(state.calls.length, callCount);
    assert.equal(state.operations[0].code, 'OPERATION_OUTCOME_UNKNOWN');
  }
});

test('capabilities, stores, inventory state and tenant scope reject before adapter side effects', async () => {
  const cases = [
    [{ label: { providerCapabilities: { products: true, bindings: false }, capabilityOverrides: { bindings: true } } }, 'CAPABILITY_NOT_SUPPORTED'],
    [{ label: { capabilityOverrides: { products: false } } }, 'CAPABILITY_NOT_SUPPORTED'],
    [{ label: { externalStoreId: null } }, 'STORE_MAPPING_MISSING'],
    [{ product: { storeId: 'other-store' } }, 'PRODUCT_STORE_MISMATCH'],
    [{ label: { labelStatus: 'pending' } }, 'LABEL_NOT_AVAILABLE'],
    [{ label: { providerEnabled: false } }, 'PROVIDER_CONNECTION_INACTIVE'],
    [{ adapter: { simulated: false } }, 'PROVIDER_CONNECTION_INACTIVE'],
    [{ label: { companyId: 'other-company' } }, 'LABEL_NOT_FOUND'],
    [{ product: { companyId: 'other-company' } }, 'PRODUCT_NOT_FOUND'],
  ];
  for (const [options, expected] of cases) {
    const { service, state } = fixture(options);
    assert.equal((await service.bind(request)).code, expected);
    assert.equal(state.calls.length, 0);
    assert.equal(state.bindings.length, 0);
  }
});

test('unbind pins original connection/store, persists history and safely replays legacy or supplied keys', async () => {
  for (const supplied of [false, true]) {
    const { service, state } = fixture();
    const binding = await service.bind(request);
    const intent = { companyId, bindingId: binding.bindingId, correlationId: 'unbind-test',
      ...(supplied ? { idempotencyKey: 'stable-unbind-key' } : {}) };
    // Simulate drift in label inventory after the historical binding was created.
    state.label.connectionId = 'different-current-connection';
    state.label.externalStoreId = 'DIFFERENT-STORE';
    const outcome = await service.unbind(intent);
    assert.equal(outcome.status, 'unbound');
    const external = state.calls.find(([type]) => type === 'unbind')[1];
    assert.equal(external.connectionId, connectionId);
    assert.equal(external.externalStoreId, 'STORE-1');
    assert.equal(state.label.labelStatus, 'bound', 'late completion must not update a differently routed label');
    assert.equal((await service.unbind(intent)).status, 'unbound');
    assert.equal(state.calls.filter(([type]) => type === 'unbind').length, 1);
    assert.equal(state.bindings[0].status, 'unbound', 'history remains persisted');
  }
});

test('ambiguous unbind blocks all later attempts without releasing the label', async () => {
  const { service, state } = fixture({ adapter: { async unbindLabel() { throw new Error('Lost response'); } } });
  const binding = await service.bind(request);
  const intent = { companyId, bindingId: binding.bindingId, idempotencyKey: 'stable-unbind-key' };
  assert.equal((await service.unbind(intent)).code, 'OPERATION_OUTCOME_UNKNOWN');
  assert.equal(state.bindings[0].status, 'active');
  assert.equal((await service.unbind({ ...intent, idempotencyKey: 'another-unbind-key' })).status, 'pending');
  assert.equal(state.operations.filter((operation) => operation.type === 'unbind').length, 1);
});

test('concurrent unbind retries reserve once and a completed old unbind cannot clear a later binding', async () => {
  let started;
  let finish;
  const waiting = new Promise((resolve) => { started = resolve; });
  const release = new Promise((resolve) => { finish = resolve; });
  let calls = 0;
  const { service, state } = fixture({ adapter: { async unbindLabel() {
    calls++;
    started();
    await release;
    return { status: 'unbound' };
  } } });
  const binding = await service.bind(request);
  const intent = { companyId, bindingId: binding.bindingId, idempotencyKey: 'stable-unbind-key' };
  const first = service.unbind(intent);
  await waiting;
  assert.equal((await service.unbind(intent)).status, 'pending');
  finish();
  assert.equal((await first).status, 'unbound');
  const later = await service.bind({ ...request, idempotencyKey: 'later-binding-key' });
  assert.equal(later.status, 'succeeded');
  assert.equal((await service.unbind(intent)).status, 'unbound');
  assert.equal(state.label.labelStatus, 'bound');
  assert.equal(state.bindings.find((entry) => entry.id === later.bindingId).status, 'active');
  assert.equal(calls, 1);
});

test('unbind respects capability overrides and connection lifecycle without losing existing bindings', async () => {
  for (const change of [
    { capabilityOverrides: { unbinding: false } },
    { providerEnabled: false },
    { connectionStatus: 'disabled' },
  ]) {
    const { service, state } = fixture();
    const binding = await service.bind(request);
    Object.assign(state.label, change);
    const result = await service.unbind({ companyId, bindingId: binding.bindingId });
    assert.equal(result.problem[0], 409);
    assert.equal(state.bindings[0].status, 'active');
    assert.equal(state.calls.some(([type]) => type === 'unbind'), false);
  }
});

test('rebinding an unchanged product skips republishing, like V1; changes or provider rejections republish', async () => {
  const { service, state } = fixture({ product: { gtin: '7501', title: 'Leche', price: 10 } });
  const publishes = () => state.calls.filter(([type]) => type === 'publish').length;
  const cycle = async (suffix) => {
    const bound = await service.bind({ ...request, idempotencyKey: `bind-${suffix}` });
    assert.equal(bound.status, 'succeeded');
    assert.equal((await service.unbind({ companyId, bindingId: bound.bindingId, idempotencyKey: `unbind-${suffix}` })).status, 'unbound');
  };
  await cycle('first');
  assert.equal(publishes(), 1);
  await cycle('unchanged');
  assert.equal(publishes(), 1, 'the provider already holds this exact item');
  state.product.price = 11;
  await cycle('price-change');
  assert.equal(publishes(), 2);

  let bindCalls = 0;
  const flaky = fixture({ product: { gtin: '7501', title: 'Leche', price: 10 }, adapter: { async bindLabel(context) {
    flaky.state.calls.push(['bind', context]);
    if (++bindCalls === 2) {
      throw Object.assign(new Error('Item not found'), { code: 'ZKONG_NOT_FOUND' });
    }
    return { status: 'bound', externalOperationId: 'op' };
  } } });
  const first = await flaky.service.bind({ ...request, idempotencyKey: 'flaky-1' });
  await flaky.service.unbind({ companyId, bindingId: first.bindingId, idempotencyKey: 'flaky-unbind' });
  const retried = await flaky.service.bind({ ...request, idempotencyKey: 'flaky-2' });
  assert.equal(retried.status, 'succeeded');
  assert.equal(flaky.state.calls.filter(([type]) => type === 'publish').length, 2, 'republished after the rejection');
});
