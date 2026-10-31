'use strict';

const { createProblemDetails } = require('@esl-v2/shared-contracts');

class ProviderAdapterNotFoundError extends Error {
  constructor(adapterKey) {
    super(`No provider adapter is registered for '${adapterKey}'.`);
    this.name = 'ProviderAdapterNotFoundError';
    this.adapterKey = adapterKey;
  }
}

function createProviderRegistry() {
  const adapters = new Map();

  return Object.freeze({
    register(adapter) {
      if (!adapter || typeof adapter.adapterKey !== 'string' || !adapter.adapterKey.trim()) {
        throw new TypeError('Provider adapter must declare a non-empty adapterKey.');
      }

      if (typeof adapter.version !== 'string' || !adapter.version.trim()) {
        throw new TypeError('Provider adapter must declare a version.');
      }

      if (typeof adapter.capabilities !== 'object' || adapter.capabilities === null) {
        throw new TypeError('Provider adapter must declare capabilities.');
      }
      for (const [capability, method] of Object.entries({
        bindings: 'bindLabel', unbinding: 'unbindLabel', products: 'publishProduct',
        templateAssignment: 'assignTemplate', accessPointAssignment: 'assignAccessPoint',
      })) {
        if (adapter.capabilities[capability] === true && typeof adapter[method] !== 'function') {
          throw new TypeError(`Capability '${capability}' requires '${method}'.`);
        }
      }

      if (adapters.has(adapter.adapterKey)) {
        throw new Error(`Provider adapter '${adapter.adapterKey}' is already registered.`);
      }

      adapters.set(adapter.adapterKey, Object.freeze({
        ...adapter, capabilities: Object.freeze({ ...adapter.capabilities }),
      }));
    },
    resolve(adapterKey) {
      const adapter = adapters.get(adapterKey);
      if (!adapter) throw new ProviderAdapterNotFoundError(adapterKey);
      return adapter;
    },
    list() {
      return [...adapters.values()];
    },
  });
}

function effectiveCapabilities(adapter, providerCapabilities = {}, overrides = {}) {
  return Object.fromEntries(Object.entries(adapter?.capabilities ?? {}).map(([key, enabled]) => [
    key, enabled === true && providerCapabilities?.[key] === true && overrides?.[key] !== false,
  ]));
}

module.exports = {
  ProviderAdapterNotFoundError,
  createProblemDetails,
  createProviderRegistry,
  effectiveCapabilities,
};