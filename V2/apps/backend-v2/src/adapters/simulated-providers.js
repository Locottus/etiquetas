'use strict';

const { createProviderRegistry } = require('@esl-v2/provider-sdk');
const { createZkong2Simulator } = require('./zkong2-simulator');

function createSimulatedProvider({ adapterKey, providerCode, operationPrefix }) {
  return Object.freeze({
    adapterKey,
    version: '1.0.0-simulator',
    simulated: true,
    configSchema: Object.freeze({ type: 'object', properties: { simulationProfile: { const: 'SIMULATED' } }, additionalProperties: false }),
    secretSchema: Object.freeze({ type: 'object', properties: {}, additionalProperties: false }),
    capabilities: Object.freeze({
      authentication: true,
      stores: true,
      products: true,
      labels: true,
      bindings: true,
      unbinding: true,
    }),
    async testConnection() {
      return { status: 'ready', simulated: true, providerCode };
    },
    async publishProduct({ product, connectionId }) {
      return {
        externalId: `${operationPrefix}:${connectionId}:product:${product.sku || product.id}`,
        connectionId,
        simulated: true,
      };
    },
    async bindLabel({ label, product, connectionId, idempotencyKey }) {
      return {
        status: 'bound',
        externalOperationId: `${operationPrefix}:bind:${idempotencyKey}`,
        externalLabelCode: label.displayCode,
        externalProductCode: product.sku || product.id,
        connectionId,
        simulated: true,
      };
    },
    async unbindLabel({ label, connectionId, idempotencyKey }) {
      return {
        status: 'unbound',
        externalOperationId: `${operationPrefix}:unbind:${idempotencyKey}`,
        externalLabelCode: label.displayCode,
        connectionId,
        simulated: true,
      };
    },
  });
}

function createDemoProviderRegistry() {
  const registry = createProviderRegistry();

  registry.register(createSimulatedProvider({
    adapterKey: 'zkong',
    providerCode: 'zkong',
    operationPrefix: 'zkong-sim',
  }));
  registry.register(createZkong2Simulator());
  registry.register(createSimulatedProvider({
    adapterKey: 'generic-simulator',
    providerCode: 'generic-simulator',
    operationPrefix: 'generic-sim',
  }));

  return registry;
}

const demoProviderRegistry = createDemoProviderRegistry();

module.exports = { createDemoProviderRegistry, demoProviderRegistry };