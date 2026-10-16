'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createDemoProviderRegistry } = require('../src/adapters/simulated-providers');
const { createZkong2Simulator } = require('../src/adapters/zkong2-simulator');
const { createZkong2Emulator } = require('../src/adapters/zkong2-emulator');

const product = { id: 'product-1', sku: 'SKU-1', gtin: '0001234567890', title: 'Coffee', price: 12.75, currency: 'USD' };
const context = {
  companyId: 'company-1', connectionId: 'account-1', externalStoreId: 'shop-1',
  product, label: { id: 'label-1', displayCode: 'REMOTE:001' }, idempotencyKey: 'request-1',
};
const scope = (value) => ({ tenant: value.companyId, account: value.connectionId, shop: value.externalStoreId });

test('ZKONG2 maps its distinct provider protocol into the neutral driver contract', async () => {
  const emulator = createZkong2Emulator();
  const driver = createZkong2Simulator({ emulator });
  assert.equal((await driver.testConnection()).providerCode, 'zkong2');
  const mapped = await driver.publishProduct(context);
  assert.match(mapped.externalId, /^z2-item-/);
  const bound = await driver.bindLabel(context);
  assert.equal(bound.status, 'bound');
  assert.equal(bound.externalLabelCode, 'REMOTE:001');
  assert.equal(bound.externalProductCode, mapped.externalId);
  assert.equal(bound.connectionId, context.connectionId);
  assert.equal(bound.simulated, true);
  assert.deepEqual(emulator.inspect(scope(context)).displays, [['REMOTE:001', mapped.externalId]]);
  const item = emulator.inspect(scope(context)).items[0][1];
  assert.deepEqual(item, {
    itemKey: product.id, merchantSku: product.sku, barcode: product.gtin,
    caption: product.title, amount: 12.75, money: 'USD',
  });
  assert.equal((await driver.unbindLabel({ ...context, idempotencyKey: 'unbind-1' })).status, 'unbound');
  assert.deepEqual(emulator.inspect(scope(context)).displays, []);
});

test('one canonical product has isolated mappings in two accounts, stores and companies', async () => {
  const emulator = createZkong2Emulator();
  const driver = createZkong2Simulator({ emulator });
  const contexts = [
    context, { ...context, connectionId: 'account-2' },
    { ...context, externalStoreId: 'shop-2' }, { ...context, companyId: 'company-2' },
  ];
  const mappings = [];
  for (const entry of contexts) {
    mappings.push((await driver.publishProduct(entry)).externalId);
    await driver.bindLabel(entry);
  }
  assert.equal(new Set(mappings).size, contexts.length);
  await driver.unbindLabel({ ...context, idempotencyKey: 'unbind-1' });
  assert.deepEqual(emulator.inspect(scope(context)).displays, []);
  for (const entry of contexts.slice(1)) assert.equal(emulator.inspect(scope(entry)).displays.length, 1);
});

test('publishing in one account cannot authorize binding in a different account or store', async () => {
  const emulator = createZkong2Emulator();
  const driver = createZkong2Simulator({ emulator });
  await driver.publishProduct(context);
  for (const entry of [{ ...context, connectionId: 'account-2' }, { ...context, externalStoreId: 'shop-2' }]) {
    await assert.rejects(driver.bindLabel(entry), { code: 'PRODUCT_MAPPING_MISSING' });
    assert.equal(emulator.inspect(scope(entry)).displays.length, 0);
  }
});

test('idempotency replays do not repeat effects or undo a newer label binding', async () => {
  const emulator = createZkong2Emulator();
  const driver = createZkong2Simulator({ emulator });
  const mapping = await driver.publishProduct(context);
  assert.deepEqual(await driver.publishProduct(context), mapping);
  const first = await driver.bindLabel(context);
  assert.deepEqual(await driver.bindLabel(context), first);
  const unbind = { ...context, idempotencyKey: 'unbind-1' };
  const detached = await driver.unbindLabel(unbind);
  await driver.bindLabel({ ...context, idempotencyKey: 'bind-2' });
  assert.deepEqual(await driver.unbindLabel(unbind), detached);
  assert.deepEqual(emulator.inspect(scope(context)).displays, [['REMOTE:001', mapping.externalId]]);
  assert.equal(emulator.inspect(scope(context)).receiptCount, 4);
  await assert.rejects(driver.publishProduct({
    ...context, product: { ...product, price: 15 },
  }), { code: 'IDEMPOTENCY_CONFLICT' });
});

test('same SKU on distinct canonical products never aliases their provider identity', async () => {
  const driver = createZkong2Simulator();
  const first = await driver.publishProduct(context);
  const second = await driver.publishProduct({ ...context, product: { ...product, id: 'product-2' }, idempotencyKey: 'publish-2' });
  assert.notEqual(first.externalId, second.externalId);
});

test('independent registry instances do not share provider state', async () => {
  const first = createDemoProviderRegistry();
  const second = createDemoProviderRegistry();
  await first.resolve('zkong2-simulator').publishProduct(context);
  await assert.rejects(second.resolve('zkong2-simulator').bindLabel(context), { code: 'PRODUCT_MAPPING_MISSING' });
  assert.equal((await first.resolve('zkong').bindLabel(context)).status, 'bound');
});

test('missing scope, missing keys and invalid prices fail instead of reporting successful writes', async () => {
  const driver = createZkong2Simulator();
  for (const field of ['companyId', 'connectionId', 'externalStoreId', 'idempotencyKey']) {
    await assert.rejects(driver.publishProduct({ ...context, [field]: '' }), { code: 'INVALID_REQUEST' });
  }
  await assert.rejects(driver.publishProduct({ ...context, product: { ...product, price: NaN } }), { code: 'INVALID_REQUEST' });
  await assert.rejects(driver.publishProduct({ ...context, product: { ...product, price: Infinity } }), { code: 'INVALID_REQUEST' });
  const nullable = await driver.publishProduct({ ...context, product: { ...product, price: null, currency: null } });
  assert.match(nullable.externalId, /^z2-item-/);
});

test('emulated provider rejects foreign item identities and unsupported commands', async () => {
  const emulator = createZkong2Emulator();
  const published = await emulator.execute({
    scope: scope(context), command: 'item.upsert', requestKey: 'publish',
    payload: { itemKey: 'product-1', amount: 10 },
  });
  await assert.rejects(emulator.execute({
    scope: scope({ ...context, connectionId: 'other' }), command: 'display.attach', requestKey: 'bind',
    payload: { displayRef: 'TAG', itemRef: published.data.itemRef },
  }), { code: 'PRODUCT_MAPPING_MISSING' });
  await assert.rejects(emulator.execute({
    scope: scope(context), command: 'unknown', requestKey: 'unknown', payload: {},
  }), { code: 'CAPABILITY_NOT_SUPPORTED' });
});

test('provider timeout and malformed replies propagate as errors, never as canonical success', async () => {
  const unavailable = createZkong2Simulator({
    emulator: { async execute() { const error = new Error('Emulated timeout'); error.code = 'ETIMEDOUT'; throw error; } },
  });
  await assert.rejects(unavailable.publishProduct(context), { code: 'ETIMEDOUT' });
  const invalid = createZkong2Simulator({ emulator: { async execute() { return { result: 'PENDING' }; } } });
  await assert.rejects(invalid.publishProduct(context), { code: 'INVALID_PROVIDER_RESPONSE' });
});

test('accepted but incomplete publication receipts never populate the local product mapping', async () => {
  for (const response of [
    { result: 'ACCEPTED', data: { itemRef: 'item-1' } },
    { result: 'ACCEPTED', receiptId: 'receipt-1', data: { itemRef: ' ' } },
    { result: 'ACCEPTED', receiptId: '', data: { itemRef: 'item-1' } },
  ]) {
    const driver = createZkong2Simulator({ emulator: { async execute() { return response; } } });
    await assert.rejects(driver.publishProduct(context), { code: 'INVALID_PROVIDER_RESPONSE' });
    await assert.rejects(driver.bindLabel(context), { code: 'PRODUCT_MAPPING_MISSING' });
  }
});

test('binding and unbinding reject confirmations with mismatched identities or missing receipts', async () => {
  for (const mutation of ['displayRef', 'itemRef', 'receiptId']) {
    const emulator = createZkong2Emulator();
    const driver = createZkong2Simulator({
      emulator: {
        async execute(request) {
          const response = await emulator.execute(request);
          if (request.command !== 'item.upsert') {
            if (mutation === 'receiptId') response.receiptId = '';
            else response.data[mutation] = 'wrong-identity';
          }
          return response;
        },
      },
    });
    await driver.publishProduct(context);
    await assert.rejects(driver.bindLabel(context), { code: 'INVALID_PROVIDER_RESPONSE' });
    if (mutation !== 'itemRef') {
      await assert.rejects(driver.unbindLabel({ ...context, idempotencyKey: 'unbind-1' }), { code: 'INVALID_PROVIDER_RESPONSE' });
    }
  }
});
