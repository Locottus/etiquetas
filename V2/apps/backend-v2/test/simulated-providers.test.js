'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createDemoProviderRegistry } = require('../src/adapters/simulated-providers');

test('registers two independent simulated provider adapters', () => {
  const registry = createDemoProviderRegistry();

  assert.deepEqual(registry.list().map((adapter) => adapter.adapterKey), [
    'zkong',
    'zkong2-simulator',
  ]);
  assert.ok(registry.list().every((adapter) => adapter.simulated));
});

test('simulated providers produce connection-scoped, provider-distinct operations', async () => {
  const registry = createDemoProviderRegistry();
  const label = { displayCode: 'TAG-001' };
  const product = { id: 'product-1', sku: 'SKU-1' };
  const context = { label, product, connectionId: 'connection-1', idempotencyKey: 'request-1' };
  const zkong = registry.resolve('zkong');
  const zkong2 = registry.resolve('zkong2-simulator');

  const [first, second] = await Promise.all([
    zkong.bindLabel(context),
    zkong2.bindLabel(context),
  ]);

  assert.equal(first.connectionId, 'connection-1');
  assert.equal(second.connectionId, 'connection-1');
  assert.notEqual(first.externalOperationId, second.externalOperationId);
  assert.equal(first.simulated, true);
  assert.equal(second.simulated, true);
});