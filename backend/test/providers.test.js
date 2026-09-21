const test = require('node:test');
const assert = require('node:assert/strict');

const { ZkongProvider } = require('../src/modules/providers/zkong.provider');
const {
  buildZkongSyncPayload,
  resolveZkongTenant,
  buildZkongSyncDiagnostics,
  listZkongBindings,
  syncLabelToZkong,
  bindZkongLabel,
  bindZkongItemPriceTag,
  bindZkongMultiTemplate,
  refreshZkongPriceTags,
  unbindZkongPriceTags,
  uploadZkongOrdinaryProductImage,
  deleteZkongProductImages,
  uploadZkongMerchantMedia,
  uploadZkongMerchantVideo
} = require('../src/modules/providers/provider.service');

test('buildZkongSyncPayload preserves company and store context for labels', () => {
  const payload = buildZkongSyncPayload({
    productCode: 'FP-100',
    productSku: 'SKU-100',
    itemTitle: 'Etiqueta A',
    barCode: 'SKU-100',
    custFeature1: 'Fast-Price.com',
    custFeature2: 'Tienda Norte',
    zkongStoreId: '1760015968050'
  });

  assert.equal(payload.itemList[0].productCode, 'FP-100');
  assert.equal(payload.itemList[0].productSku, 'SKU-100');
  assert.equal(payload.itemList[0].custFeature1, 'Fast-Price.com');
  assert.equal(payload.itemList[0].custFeature2, 'Tienda Norte');
  assert.equal(payload.storeId, 1760015968050);
});

test('buildZkongSyncPayload maps the label description and price into the sync payload', () => {
  const payload = buildZkongSyncPayload({
    productCode: 'FP-101',
    itemTitle: 'Etiqueta B',
    promotionText: 'Oferta limitada',
    barCode: 'SKU-101',
    price: '19.99',
    zkongStoreId: '1760015968050'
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

test('bindZkongMultiTemplate preserves product order in the ZKONG bindMulti payload', async () => {
  const requests = [];

  const result = await bindZkongMultiTemplate({
    account: 'demo',
    password: 'secret',
    baseUrl: 'https://zkong.test',
    language: 'en'
  }, {
    storeId: '1584608946868',
    priceTagCode: '100005939',
    templateId: 1523,
    itemOrders: [
      { itemCode: '12001445', order: 1 },
      { itemCode: '12001446', order: 2 }
    ]
  }, {}, async (url, options) => {
    requests.push({ url, options });
    return {
      ok: true,
      json: async () => ({ success: true, code: 13006, message: 'Binding accepted' })
    };
  }, async () => ({ success: true, data: { token: 'abc' } }));

  assert.equal(requests.length, 1);
  assert.ok(requests[0].url.endsWith('/zk/bind/bindMulti'));
  assert.deepEqual(JSON.parse(requests[0].options.body), {
    storeId: 1584608946868,
    priceTagCode: '100005939',
    templateId: 1523,
    itemOrders: [
      { itemCode: '12001445', order: 1 },
      { itemCode: '12001446', order: 2 }
    ],
    shelfNum: ''
  });
  assert.equal(result.code, 13006);
});

test('bindZkongMultiTemplate rejects more than ten products before calling ZKONG', async () => {
  let requestCalled = false;

  await assert.rejects(
    bindZkongMultiTemplate({ baseUrl: 'https://zkong.test' }, {
      storeId: '1584608946868',
      priceTagCode: '100005939',
      templateId: 1523,
      itemOrders: Array.from({ length: 11 }, (_, index) => ({ itemCode: `P-${index + 1}`, order: index + 1 }))
    }, {}, async () => {
      requestCalled = true;
      return { ok: true, json: async () => ({ success: true, code: 13006 }) };
    }, async () => ({ success: true, data: { token: 'abc' } })),
    /up to 10 products/
  );

  assert.equal(requestCalled, false);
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
    productCode: 'FP-102',
    itemTitle: 'Etiqueta C',
    promotionText: 'Oferta especial',
    price: '12.50',
    barCode: 'SKU-102',
    zkongStoreId: '1630484444737',
    custFeature1: 'Fast-Price.com'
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
  assert.equal(Number(JSON.parse(requests[0].options.body).agencyId), 1558577702698);
  assert.equal(Number(JSON.parse(requests[0].options.body).merchantId), 1757990632420);
  assert.equal(result.batchImport.code, 10000);
  assert.ok(Array.isArray(result.warnings));
});

test('syncLabelToZkong reauthenticates once when the provider session expires', async () => {
  let authCalls = 0;
  let requestCalls = 0;

  const result = await syncLabelToZkong({
    productCode: 'FP-REAUTH',
    productSku: 'FP-REAUTH',
    barCode: 'FP-REAUTH',
    itemTitle: 'Reauth item',
    price: '1',
    zkongStoreId: '1630484444737'
  }, {
    account: 'demo',
    password: 'secret',
    baseUrl: 'https://zkong.test',
    language: 'en'
  }, async () => {
    requestCalls += 1;
    if (requestCalls === 1) {
      return { ok: false, status: 401 };
    }
    return { ok: true, json: async () => ({ success: true, code: 10000 }) };
  }, async () => {
    authCalls += 1;
    return {
      success: true,
      data: {
        token: `token-${authCalls}`,
        currentUser: { agencyId: 1558577702698, merchantId: 1757990632420 }
      }
    };
  });

  assert.equal(authCalls, 2);
  assert.equal(requestCalls, 2);
  assert.equal(result.batchImport.code, 10000);
});

test('syncLabelToZkong retries with fallback payload when provider returns 17051', async () => {
  const requests = [];
  let callCount = 0;

  const result = await syncLabelToZkong({
    productCode: 'FP-103',
    itemTitle: 'Etiqueta D',
    promotionText: 'Promo test',
    price: '188.75',
    barCode: '816753723',
    zkongStoreId: '1630484444737',
    custFeature1: 'Fast-Price.com',
    attrCategory: 'DUMMY_CAT',
    attrName: 'DUMMY_ATTR',
    productSku: 'DUMMY-SKU-1'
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
  const diagnostics = await buildZkongSyncDiagnostics({ productCode: '816753723', zkongStoreId: '1760015968050' }, {
    account: 'demo',
    password: 'secret',
    storeId: '1760015968050',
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

test('listZkongBindings queries /zk/bind/findBinds and returns bound ESL rows', async () => {
  const requests = [];

  const bindings = await listZkongBindings({
    account: 'demo',
    password: 'secret',
    baseUrl: 'https://zkong.test',
    language: 'en'
  }, {
    storeId: '1588041156676',
    page: 1,
    size: 200,
    maxPages: 1
  }, async (url, options) => {
    requests.push({ url, options });
    return {
      ok: true,
      json: async () => ({
        success: true,
        code: 13001,
        data: {
          list: [
            {
              priceTagCode: 'A0A3B8204C96',
              itemBindInfos: [{ itemBarCode: '123456789', itemTitle: 'Red Fuji Apple' }]
            }
          ],
          totalPages: 1,
          page: 1
        }
      })
    };
  }, async () => ({
    success: true,
    data: {
      token: 'abc'
    }
  }));

  assert.equal(requests.length, 1);
  assert.ok(requests[0].url.includes('/zk/bind/findBinds/1/200'));
  assert.equal(JSON.parse(requests[0].options.body).storeId, 1588041156676);
  assert.equal(bindings.length, 1);
  assert.equal(bindings[0].priceTagCode, 'A0A3B8204C96');
});

test('bindZkongLabel maps local label values to bindItemPriceTag endpoint', async () => {
  const requests = [];

  const result = await bindZkongLabel({
    account: 'demo',
    password: 'secret',
    baseUrl: 'https://zkong.test',
    language: 'en'
  }, {
    productCode: '816753723',
    barCode: '816753723',
    zkongStoreId: '1588041156676',
    priceTagBarCode: 'A0A3B807F374'
  }, {
    shelfNum: 'A-01'
  }, {}, async (url, options) => {
    requests.push({ url, options });
    return {
      ok: true,
      json: async () => ({ success: true, code: 10000, message: 'bind ok' })
    };
  }, async () => ({
    success: true,
    data: {
      token: 'abc'
    }
  }));

  assert.equal(requests.length, 1);
  assert.ok(requests[0].url.includes('/zk/bind/bindItemPriceTag/1'));

  const body = JSON.parse(requests[0].options.body);
  assert.equal(body.storeId, 1588041156676);
  assert.equal(body.itemBarCode, '816753723');
  assert.equal(body.priceTagCode, 'A0A3B807F374');
  assert.equal(body.shelfNum, 'A-01');
  assert.equal(result.response.code, 10000);
});

test('bindZkongLabel treats an existing product and ESL bond as success', async () => {
  const result = await bindZkongLabel({
    account: 'demo',
    password: 'secret',
    baseUrl: 'https://zkong.test',
    language: 'en'
  }, {}, {
    storeId: '1588041156676',
    itemBarCode: 'IO22716',
    priceTagCode: '865995933'
  }, {}, async () => ({
    ok: true,
    json: async () => ({
      success: false,
      code: 13026,
      message: 'The bond between the product and the ESL already exists,',
      originalMessage: '该商品和价签的绑定关系已存在'
    })
  }), async () => ({
    success: true,
    data: { token: 'abc' }
  }));

  assert.equal(result.response.success, true);
  assert.equal(result.response.code, 13026);
  assert.equal(result.response.alreadyBound, true);
});

test('unbindZkongPriceTags calls batchUnbind with unique esl barcodes', async () => {
  const requests = [];

  const result = await unbindZkongPriceTags({
    account: 'demo',
    password: 'secret',
    baseUrl: 'https://zkong.test',
    language: 'en'
  }, {
    storeId: '1588041156676',
    priceTagCodes: ['100000886', '100000886', '100000998']
  }, {}, async (url, options) => {
    requests.push({ url, options });
    return {
      ok: true,
      json: async () => ({ success: true, code: 10000, message: 'unbind ok' })
    };
  }, async () => ({
    success: true,
    data: {
      token: 'abc'
    }
  }));

  assert.equal(requests.length, 1);
  assert.ok(requests[0].url.includes('/zk/bind/batchUnbind'));

  const body = JSON.parse(requests[0].options.body);
  assert.equal(body.storeId, 1588041156676);
  assert.deepEqual(body.tagItemBinds, [
    { eslBarcode: '100000886' },
    { eslBarcode: '100000998' }
  ]);
  assert.deepEqual(result.priceTagCodes, ['100000886', '100000998']);
});

test('uploadZkongOrdinaryProductImage sends multipart payload with store context', async () => {
  const requests = [];

  const result = await uploadZkongOrdinaryProductImage({
    account: 'demo',
    password: 'secret',
    baseUrl: 'https://zkong.test',
    language: 'en'
  }, {
    merchantId: '1757990632420',
    barcode: '816753723',
    picNum: '1',
    storeId: '1588041156676'
  }, {
    originalname: 'image.png',
    mimetype: 'image/png',
    buffer: Buffer.from('image-bytes')
  }, async (url, options) => {
    requests.push({ url, options });
    return {
      ok: true,
      text: async () => '{"success":true,"code":10000,"data":"group1/M00/uploaded.png"}'
    };
  }, async () => ({
    success: true,
    data: {
      token: 'abc'
    }
  }));

  assert.equal(requests.length, 1);
  assert.ok(requests[0].url.includes('/zk/itemPic/uploadItemPic'));
  assert.ok(requests[0].url.includes('merchantId=1757990632420'));
  assert.ok(requests[0].url.includes('barcode=816753723'));
  assert.ok(requests[0].options.body.get('multipartFile'));
  assert.equal(result.mediaPath, 'group1/M00/uploaded.png');
  assert.equal(result.requestSummary.storeId, '1588041156676');
});

test('uploadZkongMerchantMedia sends multipart payload to the merchant upload endpoint', async () => {
  const requests = [];

  const result = await uploadZkongMerchantMedia({
    account: 'demo',
    password: 'secret',
    baseUrl: 'https://zkong.test',
    language: 'en'
  }, {
    merchantId: '1757990632420'
  }, {
    originalname: 'asset.jpg',
    mimetype: 'image/jpeg',
    buffer: Buffer.from('asset-bytes')
  }, async (url, options) => {
    requests.push({ url, options });
    return {
      ok: true,
      text: async () => '{"success":true,"code":10000,"data":"group1/M00/asset.jpg"}'
    };
  }, async () => ({
    success: true,
    data: { token: 'abc' }
  }));

  assert.equal(requests.length, 1);
  assert.ok(requests[0].url.includes('/lcd/content/upload'));
  assert.ok(requests[0].url.includes('merchantId=1757990632420'));
  assert.equal(result.mediaPath, 'group1/M00/asset.jpg');
});

test('deleteZkongProductImages posts the requested pic indexes', async () => {
  const requests = [];

  const result = await deleteZkongProductImages({
    account: 'demo',
    password: 'secret',
    baseUrl: 'https://zkong.test',
    language: 'en'
  }, {
    merchantId: '1757990632420',
    barcode: '816753723',
    picIndex: [1, 1, 2],
    storeId: '1588041156676'
  }, async (url, options) => {
    requests.push({ url, options });
    return {
      ok: true,
      json: async () => ({ success: true, code: 10000, message: 'deleted' })
    };
  }, async () => ({
    success: true,
    data: { token: 'abc' }
  }));

  assert.equal(requests.length, 1);
  assert.ok(requests[0].url.includes('/zk/item/delItemPic'));
  assert.ok(requests[0].url.includes('merchantId=1757990632420'));
  assert.deepEqual(JSON.parse(requests[0].options.body).picIndex, [1, 2]);
  assert.equal(result.requestSummary.barcode, '816753723');
});

test('uploadZkongMerchantVideo sends multipart payload to the video endpoint', async () => {
  const requests = [];

  const result = await uploadZkongMerchantVideo({
    account: 'demo',
    password: 'secret',
    baseUrl: 'https://zkong.test',
    language: 'en'
  }, {
    merchantId: '1757990632420'
  }, {
    originalname: 'clip.mp4',
    mimetype: 'video/mp4',
    buffer: Buffer.from('video-bytes')
  }, async (url, options) => {
    requests.push({ url, options });
    return {
      ok: true,
      text: async () => '{"success":true,"code":10000,"data":"group1/M00/clip.mp4"}'
    };
  }, async () => ({
    success: true,
    data: { token: 'abc' }
  }));

  assert.equal(requests.length, 1);
  assert.ok(requests[0].url.includes('/lcd/content/uploadVideo'));
  assert.ok(requests[0].url.includes('merchantId=1757990632420'));
  assert.equal(result.mediaPath, 'group1/M00/clip.mp4');
});

test('bindZkongItemPriceTag auto-creates product when product does not exist (code 17004) and retries binding', async () => {
  const requests = [];

  const result = await bindZkongItemPriceTag({
    account: 'demo',
    password: 'secret',
    baseUrl: 'https://zkong.test',
    language: 'en'
  }, {
    storeId: '1588041156676',
    itemBarCode: 'PROD-NEW-99',
    priceTagCode: 'ESL-TAG-99'
  }, {}, async (url, options) => {
    requests.push({ url, options });
    if (requests.length === 1) {
      return {
        ok: true,
        json: async () => ({
          success: false,
          code: 17004,
          message: 'Product does not exist'
        })
      };
    }
    return {
      ok: true,
      json: async () => ({ success: true, code: 10000, message: 'ok' })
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

  assert.equal(requests.length, 3);
  assert.ok(requests[0].url.includes('/zk/bind/bindItemPriceTag/1'));
  assert.ok(requests[1].url.includes('/zk/item/batchImportItem'));
  assert.ok(requests[2].url.includes('/zk/bind/bindItemPriceTag/1'));
  assert.equal(result.code, 10000);
});

test('refreshZkongPriceTags posts to /zk/bind/updateForceByBarCodes with storeId and barCodeList', async () => {
  const requests = [];

  const result = await refreshZkongPriceTags({
    account: 'demo',
    password: 'secret',
    baseUrl: 'https://zkong.test',
    language: 'en'
  }, {
    storeId: '1588041156676',
    barCodeList: ['ESL-TAG-1', 'ESL-TAG-2']
  }, {}, async (url, options) => {
    requests.push({ url, options });
    return {
      ok: true,
      json: async () => ({ success: true, code: 10000, message: 'refreshed' })
    };
  }, async () => ({
    success: true,
    data: { token: 'abc' }
  }));

  assert.equal(requests.length, 1);
  assert.ok(requests[0].url.includes('/zk/bind/updateForceByBarCodes'));
  const body = JSON.parse(requests[0].options.body);
  assert.equal(body.storeId, 1588041156676);
  assert.deepEqual(body.barCodeList, ['ESL-TAG-1', 'ESL-TAG-2']);
  assert.equal(result.code, 10000);
});
