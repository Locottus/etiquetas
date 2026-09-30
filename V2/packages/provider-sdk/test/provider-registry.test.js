'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createProviderRegistry, ProviderAdapterNotFoundError } = require('../src');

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

test('rejects duplicate adapter keys and unknown adapters', () => {
  const registry = createProviderRegistry();
  registry.register(adapter);

  assert.throws(() => registry.register(adapter), /already registered/);
  assert.throws(() => registry.resolve('missing'), ProviderAdapterNotFoundError);
});