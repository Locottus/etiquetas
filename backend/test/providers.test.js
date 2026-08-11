const test = require('node:test');
const assert = require('node:assert/strict');

const { ZkongProvider } = require('../src/modules/providers/zkong.provider');
const { buildZkongSyncPayload, syncLabelToZkong } = require('../src/modules/providers/provider.service');

test('buildZkongSyncPayload preserves company and store context for labels', () => {
  const payload = buildZkongSyncPayload({
    codigo: 'FP-100',
    nombre: 'Etiqueta A',
    itemBarcode: 'SKU-100',
    empresaId: 'company-1',
    storeId: 'Tienda Norte',
    metadata: { empresaNombre: 'Fast-Price.com' }
  });

  assert.equal(payload.itemList[0].productCode, 'FP-100');
  assert.equal(payload.itemList[0].productSku, 'SKU-100');
  assert.equal(payload.itemList[0].custFeature1, 'Fast-Price.com');
  assert.equal(payload.itemList[0].custFeature2, 'Tienda Norte');
  assert.equal(payload.storeId, 'Tienda Norte');
});

test('buildZkongSyncPayload maps the label description and price into the sync payload', () => {
  const payload = buildZkongSyncPayload({
    codigo: 'FP-101',
    nombre: 'Etiqueta B',
    descripcion: 'Oferta limitada',
    itemBarcode: 'SKU-101',
    metadata: { empresaNombre: 'Fast-Price.com', precio: '19.99' }
  });

  assert.equal(payload.itemList[0].itemTitle, 'Etiqueta B');
  assert.equal(payload.itemList[0].promotionText, 'Oferta limitada');
  assert.equal(payload.itemList[0].originalPrice, '19.99');
  assert.equal(payload.itemList[0].price, '19.99');
});

test('ZkongProvider invokes the Python helper with account and password', async () => {
  const calls = [];

  const provider = new ZkongProvider({
    baseUrl: 'https://zkong.test',
    language: 'en',
    account: 'demo',
    password: 'secret123!'
  }, (command, args) => {
    calls.push({ command, args });
    return {
      status: 0,
      stdout: '{"success":true,"data":{"token":"abc"}}',
      stderr: ''
    };
  });

  const result = await provider.authenticate();

  assert.equal(calls.length, 1);
  assert.ok(calls[0].args.includes('--account'));
  assert.ok(calls[0].args.includes('demo'));
  assert.ok(calls[0].args.includes('--password'));
  assert.ok(calls[0].args.includes('secret123!'));
  assert.deepEqual(result, { success: true, data: { token: 'abc' } });
});

test('syncLabelToZkong posts the batch import payload to ZKONG', async () => {
  const requests = [];

  const result = await syncLabelToZkong({
    codigo: 'FP-102',
    nombre: 'Etiqueta C',
    descripcion: 'Oferta especial',
    precio: '12.50',
    itemBarcode: 'SKU-102',
    storeId: 'Tienda Norte',
    metadata: { empresaNombre: 'Fast-Price.com' }
  }, {
    account: 'demo',
    password: 'secret',
    baseUrl: 'https://zkong.test',
    language: 'en'
  }, async (url, options) => {
    requests.push({ url, options });
    return {
      ok: true,
      json: async () => ({ success: true })
    };
  }, async () => ({ success: true, data: { token: 'abc' } }));

  assert.equal(requests.length, 1);
  assert.ok(requests[0].url.includes('/zk/item/batchImportItem'));
  assert.equal(requests[0].options.headers.Authorization, 'abc');
  assert.equal(JSON.parse(requests[0].options.body).itemList[0].promotionText, 'Oferta especial');
  assert.equal(JSON.parse(requests[0].options.body).itemList[0].price, '12.50');
  assert.deepEqual(result, { success: true });
});
