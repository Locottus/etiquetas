'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createProviderRegistry, ProviderAdapterNotFoundError, effectiveCapabilities } = require('../src');

const adapter = {
  adapterKey: 'test-provider',
  version: '1.0.0',
  capabilities: { bind: true },
};

test('registers and resolves an adapter by its stable adapter key', () => {
  const registry = createProviderRegistry();
  registry.register(adapter);

  assert.equal(registry.resolve('test-provider').version, '1.0.0');
  assert.equal(registry.list().length, 1);
});

test('rejects enabled binding, unbinding and product capabilities without implementations', () => {
  for (const [capability, method] of Object.entries({ bindings: 'bindLabel', unbinding: 'unbindLabel', products: 'publishProduct' })) {
    const registry = createProviderRegistry();
    assert.throws(() => registry.register({ ...adapter, capabilities: { [capability]: true } }), new RegExp(method));
    registry.register({ ...adapter, capabilities: { [capability]: true }, [method]() {} });
  }
});

test('effective capabilities cannot elevate adapter or provider denial', () => {
  const descriptor = { capabilities: { bindings: true, products: false, unbinding: true, labels: true } };
  assert.deepEqual(effectiveCapabilities(descriptor,
    { bindings: false, products: true, unbinding: true, labels: true },
    { bindings: true, products: true, unbinding: false }), {
    bindings: false, products: false, unbinding: false, labels: true,
  });
  assert.deepEqual(effectiveCapabilities(undefined, { bindings: true }), {});
});

test('rejects duplicate adapter keys and unknown adapters', () => {
  const registry = createProviderRegistry();
  registry.register(adapter);

  assert.throws(() => registry.register(adapter), /already registered/);
  assert.throws(() => registry.resolve('missing'), ProviderAdapterNotFoundError);
});