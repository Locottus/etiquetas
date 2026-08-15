const test = require('node:test');
const assert = require('node:assert/strict');

const { ZkongProvider } = require('../src/modules/providers/zkong.provider');
const { buildZkongSyncPayload, resolveZkongTenant, buildZkongSyncDiagnostics, syncLabelToZkong } = require('../src/modules/providers/provider.service');

test('buildZkongSyncPayload preserves company and store context for labels', () => {
  const payload = buildZkongSyncPayload({
    codigo: 'FP-100',
    nombre: 'Etiqueta A',
    itemBarcode: 'SKU-100',
    empresaId: 'company-1',
    storeId: 'Tienda Norte',
    metadata: { empresaNombre: 'Fast-Price.com', zkongStoreId: '1760015968050' }
  });

  assert.equal(payload.itemList[0].productCode, 'FP-100');
  assert.equal(payload.itemList[0].productSku, 'SKU-100');
  assert.equal(payload.itemList[0].custFeature1, 'Fast-Price.com');
  assert.equal(payload.itemList[0].custFeature2, 'Tienda Norte');
  assert.equal(payload.storeId, 1760015968050);
});

test('buildZkongSyncPayload maps the label description and price into the sync payload', () => {
  const payload = buildZkongSyncPayload({
    codigo: 'FP-101',
    nombre: 'Etiqueta B',
    descripcion: 'Oferta limitada',
    itemBarcode: 'SKU-101',
    metadata: { empresaNombre: 'Fast-Price.com', precio: '19.99', zkongStoreId: '1760015968050' }
  });

  assert.equal(payload.itemList[0].itemTitle, 'Etiqueta B');
  assert.equal(payload.itemList[0].promotionText, 'Oferta limitada');
  assert.equal(payload.itemList[0].originalPrice, '19.99');
  assert.equal(payload.itemList[0].price, '19.99');
});

test('resolveZkongTenant prefers login tenant over configured values', () => {
  const tenant = resolveZkongTenant({
    data: {
      currentUser: {
        agencyId: 1558577702698,
        merchantId: 1757990632420
      }
    }
  }, {
    agencyId: '1760015968050',
    merchantId: '1757990632420'
  });

  assert.equal(tenant.agencyId, '1558577702698');
  assert.equal(tenant.merchantId, '1757990632420');
  assert.equal(tenant.agencyIdSource, 'login');
  assert.equal(tenant.merchantIdSource, 'login');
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
    metadata: {
      empresaNombre: 'Fast-Price.com',
      zkongStoreId: '1630484444737'
    }
  }, {
    account: 'demo',
    password: 'secret',
    baseUrl: 'https://zkong.test',
    language: 'en'
  }, async (url, options) => {
    requests.push({ url, options });
    return {
      ok: true,
      json: async () => ({ success: true, code: 10000 })
    };
  }, async () => ({
    success: true,
    data: {
      token: 'abc',
      currentUser: {
        agencyId: 1558577702698,
        merchantId: 1757990632420
      }
    }
  }));

  assert.equal(requests.length, 1);
  assert.ok(requests[0].url.includes('/zk/item/batchImportItem'));
  assert.equal(requests[0].options.headers.Authorization, 'abc');
  assert.equal(JSON.parse(requests[0].options.body).itemList[0].promotionText, 'Oferta especial');
  assert.equal(JSON.parse(requests[0].options.body).itemList[0].price, '12.50');
  assert.equal(JSON.parse(requests[0].options.body).agencyId, '1558577702698');
  assert.equal(JSON.parse(requests[0].options.body).merchantId, '1757990632420');
  assert.equal(result.batchImport.code, 10000);
  assert.ok(Array.isArray(result.warnings));
});

test('syncLabelToZkong retries with fallback payload when provider returns 17051', async () => {
  const requests = [];
  let callCount = 0;

  const result = await syncLabelToZkong({
    codigo: 'FP-103',
    nombre: 'Etiqueta D',
    descripcion: 'Promo test',
    precio: '188.75',
    itemBarcode: '816753723',
    metadata: {
      empresaNombre: 'Fast-Price.com',
      zkongStoreId: '1630484444737',
      attrCategory: 'DUMMY_CAT',
      attrName: 'DUMMY_ATTR',
      productSku: 'DUMMY-SKU-1'
    }
  }, {
    account: 'demo',
    password: 'secret',
    baseUrl: 'https://zkong.test',
    language: 'en'
  }, async (url, options) => {
    requests.push({ url, options });
    callCount += 1;

    if (callCount === 1) {
      return {
        ok: true,
        json: async () => ({
          success: false,
          code: 17051,
          data: { temp_attr_none: ['816753723'] },
          message: null
        })
      };
    }

    return {
      ok: true,
      json: async () => ({ success: true, code: 10000 })
    };
  }, async () => ({
    success: true,
    data: {
      token: 'abc',
      currentUser: {
        agencyId: 1558577702698,
        merchantId: 1757990632420
      }
    }
  }));

  assert.equal(requests.length, 2);
  const firstBody = JSON.parse(requests[0].options.body);
  const secondBody = JSON.parse(requests[1].options.body);

  assert.equal(firstBody.itemList[0].attrCategory, 'DUMMY_CAT');
  assert.equal(secondBody.itemList[0].attrCategory, 'default');
  assert.equal(secondBody.itemList[0].attrName, 'default');
  assert.equal(secondBody.itemList[0].originalPrice, '189');
  assert.equal(secondBody.itemList[0].price, '189');
  assert.equal(result.batchImport.code, 10000);
  assert.ok(result.warnings.some((warning) => warning.includes('fallback payload')));
});

test('buildZkongSyncDiagnostics reports configured vs login mismatch', async () => {
  const diagnostics = await buildZkongSyncDiagnostics({ codigo: '816753723', metadata: { zkongStoreId: '1760015968050' } }, {
    account: 'demo',
    password: 'secret',
    agencyId: '1760015968050',
    merchantId: '1757990632420'
  }, async () => ({
    success: true,
    data: {
      token: 'abc',
      currentUser: {
        agencyId: 1558577702698,
        merchantId: 1757990632420
      }
    }
  }));

  assert.equal(diagnostics.effective.agencyId, '1558577702698');
  assert.equal(diagnostics.effective.merchantId, '1757990632420');
  assert.equal(diagnostics.mismatch.agencyId, true);
  assert.equal(diagnostics.mismatch.merchantId, false);
});
