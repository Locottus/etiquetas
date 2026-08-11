const test = require('node:test');
const assert = require('node:assert/strict');

const { ZkongProvider } = require('../src/modules/providers/zkong.provider');
const { buildZkongSyncPayload } = require('../src/modules/providers/provider.service');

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
