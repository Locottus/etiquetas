'use strict';

const { createZkong2Emulator, requiredString, simulatorError } = require('./zkong2-emulator');

function createZkong2Simulator({ emulator = createZkong2Emulator() } = {}) {
  const productMappings = new Map();
  const scopeFor = ({ companyId, connectionId, externalStoreId }) => ({
    tenant: requiredString(companyId, 'companyId'),
    account: requiredString(connectionId, 'connectionId'),
    shop: requiredString(externalStoreId, 'externalStoreId'),
  });
  const mappingKey = (scope, productId) => JSON.stringify([scope.tenant, scope.account, scope.shop, requiredString(productId, 'product.id')]);
  const labelRef = (label) => requiredString(label?.displayCode, 'label.displayCode');
  const nonemptyString = (value) => typeof value === 'string' && value.trim().length > 0;
  const confirmedReceipt = (response) => response?.result === 'ACCEPTED' && nonemptyString(response.receiptId);

  return Object.freeze({
    adapterKey: 'zkong2-simulator',
    version: '1.1.0-simulator',
    simulated: true,
    configSchema: Object.freeze({ type: 'object', properties: { simulationProfile: { enum: ['standard', 'SIMULATED'] } }, additionalProperties: false }),
    secretSchema: Object.freeze({ type: 'object', properties: {}, additionalProperties: false }),
    capabilities: Object.freeze({
      authentication: true, stores: true, products: true, labels: true, bindings: true, unbinding: true,
    }),
    async testConnection() {
      return { status: 'ready', simulated: true, providerCode: 'zkong2' };
    },
    async publishProduct(context) {
      const scope = scopeFor(context);
      const key = mappingKey(scope, context.product?.id);
      const product = context.product;
      const response = await emulator.execute({
        scope, command: 'item.upsert', requestKey: context.idempotencyKey,
        payload: { itemKey: product.id, merchantSku: product.sku ?? null, barcode: product.gtin ?? null,
          caption: product.title ?? null, amount: product.price ?? null, money: product.currency ?? null },
      });
      if (!confirmedReceipt(response) || !nonemptyString(response.data?.itemRef)) {
        throw simulatorError('INVALID_PROVIDER_RESPONSE', 'ZKONG2 did not confirm item publication.');
      }
      productMappings.set(key, response.data.itemRef);
      return { externalId: response.data.itemRef, connectionId: context.connectionId, simulated: true };
    },
    async bindLabel(context) {
      const scope = scopeFor(context);
      const itemRef = productMappings.get(mappingKey(scope, context.product?.id));
      if (!itemRef) throw simulatorError('PRODUCT_MAPPING_MISSING', 'Publish the product in the label connection and store first.');
      const displayRef = labelRef(context.label);
      const response = await emulator.execute({
        scope, command: 'display.attach', requestKey: context.idempotencyKey,
        payload: { displayRef, itemRef },
      });
      if (!confirmedReceipt(response) || response.data?.state !== 'ATTACHED' ||
          response.data.displayRef !== displayRef || response.data.itemRef !== itemRef) {
        throw simulatorError('INVALID_PROVIDER_RESPONSE', 'ZKONG2 did not confirm label attachment.');
      }
      return {
        status: 'bound', externalOperationId: response.receiptId,
        externalLabelCode: response.data.displayRef, externalProductCode: itemRef,
        connectionId: context.connectionId, simulated: true,
      };
    },
    async unbindLabel(context) {
      const scope = scopeFor(context);
      const displayRef = labelRef(context.label);
      const response = await emulator.execute({
        scope, command: 'display.detach', requestKey: context.idempotencyKey,
        payload: { displayRef },
      });
      if (!confirmedReceipt(response) || response.data?.state !== 'DETACHED' || response.data.displayRef !== displayRef) {
        throw simulatorError('INVALID_PROVIDER_RESPONSE', 'ZKONG2 did not confirm label detachment.');
      }
      return {
        status: 'unbound', externalOperationId: response.receiptId, externalLabelCode: response.data.displayRef,
        connectionId: context.connectionId, simulated: true,
      };
    },
  });
}

module.exports = { createZkong2Simulator };
