'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { createZkongAdapter } = require('../src/adapters/zkong/zkong-adapter');
const { createProvisioningService } = require('../src/production/provisioning.service');

const session = { baseUrl: 'https://esl-eu.zkong.com', token: 'tok', language: 'en', merchantId: 9, agencyId: 7 };
const connection = { id: 'c1', companyId: 'co1', secretVersion: 1, config: { account: 'acme' } };

function adapterWith(routes) {
  const requests = [];
  const fetcher = async (url, options) => {
    const parsed = new URL(url);
    requests.push({ path: parsed.pathname, query: Object.fromEntries(parsed.searchParams), body: options.body ? JSON.parse(options.body) : null });
    const handler = routes[parsed.pathname];
    return { ok: true, status: 200, json: async () => ({ success: true, code: 10000, data: handler ? handler(requests.at(-1)) : [] }) };
  };
  const cache = { get: async () => session, invalidate() {} };
  return { adapter: createZkongAdapter({ fetcher, cache, loadCredentials: async () => ({ password: 'x' }) }), requests };
}

test('listStores normalizes ZKONG stores', async () => {
  const { adapter } = adapterWith({ '/zk/store/storeList': () => [{ storeId: 11, storeName: 'Uno', status: 1 }, { storeId: 12, name: 'Dos', status: 0 }, { storeName: 'sin id' }] });
  assert.deepEqual(await adapter.listStores({ connection }), [
    { externalId: '11', name: 'Uno', enabled: true },
    { externalId: '12', name: 'Dos', enabled: false },
  ]);
});

test('resource assignment maps only documented ZKONG commands and validates before sending', async () => {
  const { adapter, requests } = adapterWith({});
  const context = { connection, externalStoreId: '555', label: { displayCode: 'TAG-1' }, product: { gtin: 'SKU-1' } };
  assert.equal((await adapter.assignAccessPoint({ ...context, accessPoint: { mac: 'aa:bb:cc:dd:ee:01' } })).status, 'accepted');
  assert.deepEqual(requests[0], { path: '/zk/bind/bindItemPriceTag/1', query: {}, body: { storeId: 555, itemBarCode: 'SKU-1', priceTagCode: 'TAG-1', shelfNum: '', apMac: 'AABBCCDDEE01' } });
  assert.equal((await adapter.assignTemplate({ ...context, template: { externalId: '1523', sceneNumber: 4 } })).status, 'accepted');
  assert.deepEqual(requests[1].body, { storeId: 555, priceTagCode: 'TAG-1', templateId: 1523, shelfNum: '', itemOrders: [{ itemCode: 'SKU-1', order: 1 }] });
  assert.equal(requests[1].path, '/zk/bind/bindMulti');
  await assert.rejects(adapter.assignTemplate({ ...context, template: { externalId: '1523', sceneNumber: 1 } }), { code: 'TEMPLATE_SCENE_NOT_SUPPORTED' });
  await assert.rejects(adapter.assignAccessPoint({ ...context, accessPoint: { mac: 'not-a-mac' } }), { code: 'ZKONG_ACCESS_POINT_INVALID' });
  assert.equal(requests.length, 2);
});

test('multiproduct assignment sends ordered codes and rejects unsafe input before provider calls', async () => {
  const { adapter, requests } = adapterWith({});
  const context = {
    connection, externalStoreId: '555', label: { displayCode: 'TAG-1' },
    template: { externalId: '1523', sceneNumber: 4, itemCount: 3 },
    products: [{ gtin: 'B1', sku: 'S1' }, { sku: 'S2' }],
  };
  assert.deepEqual(await adapter.assignMultiProductTemplate(context), {
    status: 'accepted', connectionId: 'c1', externalResourceId: '1523', externalLabelCode: 'TAG-1', productExternalIds: ['B1', 'S2'],
  });
  assert.deepEqual(requests[0], {
    path: '/zk/bind/bindMulti', query: {}, body: {
      storeId: 555, priceTagCode: 'TAG-1', templateId: 1523, shelfNum: '',
      itemOrders: [{ itemCode: 'B1', order: 1 }, { itemCode: 'S2', order: 2 }],
    },
  });
  await assert.rejects(adapter.assignMultiProductTemplate({ ...context, products: [context.products[0]] }), { code: 'ZKONG_MULTIPRODUCT_COUNT_INVALID' });
  await assert.rejects(adapter.assignMultiProductTemplate({ ...context, products: Array.from({ length: 11 }, (_, i) => ({ sku: String(i) })) }), { code: 'ZKONG_MULTIPRODUCT_COUNT_INVALID' });
  await assert.rejects(adapter.assignMultiProductTemplate({ ...context, products: [{ gtin: 'B1' }, { sku: 'B1' }] }), { code: 'ZKONG_MULTIPRODUCT_DUPLICATE' });
  await assert.rejects(adapter.assignMultiProductTemplate({ ...context, template: { ...context.template, itemCount: 1 } }), { code: 'ZKONG_TEMPLATE_CAPACITY_EXCEEDED' });
  await assert.rejects(adapter.assignMultiProductTemplate({ ...context, template: { ...context.template, sceneNumber: 1 } }), { code: 'TEMPLATE_SCENE_NOT_SUPPORTED' });
  assert.equal(requests.length, 1);
});

test('listProducts pages until a short page and maps item fields', async () => {
  const page = (n) => Array.from({ length: n }, (_, i) => ({ barCode: `B${i}`, productSku: `S${i}`, itemTitle: `T${i}`, price: '2.5' }));
  const { adapter, requests } = adapterWith({ '/zk/erp/item/list': ({ query }) => (query.page === '1' ? page(200) : page(3)) });
  const products = await adapter.listProducts({ connection, externalStoreId: '555' });
  assert.equal(products.length, 203);
  assert.equal(requests.length, 2);
  assert.deepEqual(products[0], {
    externalId: 'B0', sku: 'S0', title: 'T0', price: 2.5, originalPrice: null, promotionText: null, unitName: null,
    attrCategory: null, attrName: null, custFeatures: {},
  });
  const rich = adapterWith({ '/zk/erp/item/list': () => [{
    barCode: 'R1', itemTitle: 'Rico', price: '3', originalPrice: '4.5', promotionText: 'Oferta', unitName: 2,
    attrCategory: 'cat', attrName: 'nom', custFeature1: 'a', custFeature12: 'z', custFeature3: '  ',
  }] });
  const [full] = await rich.adapter.listProducts({ connection, externalStoreId: '555' });
  assert.deepEqual([full.originalPrice, full.promotionText, full.unitName, full.attrCategory, full.attrName], [4.5, 'Oferta', 2, 'cat', 'nom']);
  assert.deepEqual(full.custFeatures, { custFeature1: 'a', custFeature12: 'z' });
  const capped = adapterWith({ '/zk/erp/item/list': () => page(200) });
  assert.equal((await capped.adapter.listProducts({ connection, externalStoreId: '555', maxPages: 2 })).length, 400);
});

test('listAccessPoints normalizes MACs, dedupes and sends paging in the query string', async () => {
  const { adapter, requests } = adapterWith({
    '/zk/erp/ap/list': () => ({ list: [
      { id: 5, mac: 'aa:bb:cc:dd:ee:01', apName: 'AP1', model: 'M', sn: 'S1', online: 1, operstate: 1 },
      { id: 6, mac: 'AABBCCDDEE01', online: 0 },
      { id: 7, Mac: 'AABBCCDDEE02', online: 0, operstate: 'x' },
      { id: 8 },
    ] }),
  });
  const aps = await adapter.listAccessPoints({ connection, externalStoreId: '555' });
  assert.equal(requests[0].query.storeId, '555');
  assert.deepEqual(aps.map((ap) => [ap.mac, ap.online, ap.operstate]), [['AABBCCDDEE01', true, 1], ['AABBCCDDEE02', false, null]]);
  assert.equal(adapter.capabilities.accessPoints, true);
});

test('access point discovery refuses truncated inventories', async () => {
  const page = Array.from({ length: 100 }, (_, index) => ({ mac: `${index}`.padStart(12, '0') }));
  const { adapter } = adapterWith({ '/zk/erp/ap/list': () => page });
  await assert.rejects(adapter.listAccessPoints({ connection, externalStoreId: '555', maxPages: 1 }), { code: 'PROVIDER_INVENTORY_INCOMPLETE' });
});

test('listTemplates pages from 0, dedupes and normalizes template fields', async () => {
  const { adapter, requests } = adapterWith({
    '/zk/template/list/0/100': () => ({ totalPages: 1, content: [
      { id: 9, templateName: 'T1', sceneNumber: 1, hardwareType: 3, size: '2.9', resolution: '296*128', itemNum: 1, isEnable: 1 },
      { templateId: 9 },
      { id: 10, templateNumber: 'T2', flag: 0 },
      { name: 'sin id' },
    ] }),
  });
  const templates = await adapter.listTemplates({ connection, externalStoreId: '555' });
  assert.equal(requests[0].body.storeId, 555);
  assert.deepEqual(templates.map((t) => [t.externalId, t.name, t.enabled, t.hardwareType]), [['9', 'T1', true, '3'], ['10', 'T2', false, null]]);
  assert.equal(adapter.capabilities.templates, true);
});

test('template discovery refuses truncated inventories', async () => {
  const page = Array.from({ length: 100 }, (_, index) => ({ id: index + 1 }));
  const { adapter } = adapterWith({ '/zk/template/list/0/100': () => ({ totalPages: 2, content: page }) });
  await assert.rejects(adapter.listTemplates({ connection, externalStoreId: '555', maxPages: 1 }), { code: 'PROVIDER_INVENTORY_INCOMPLETE' });
});

test('uploadProductImage sends multipart with the merchant and returns the media path', async () => {
  let seen;
  const fetcher = async (url, options) => {
    seen = { url: new URL(url), headers: options.headers, file: options.body.get('multipartFile') };
    return { ok: true, status: 200, json: async () => ({ success: true, code: 10000, data: { mediaPath: '/pic/a.png' } }) };
  };
  const adapter = createZkongAdapter({ fetcher, cache: { get: async () => session, invalidate() {} }, loadCredentials: async () => ({ password: 'x' }) });
  const result = await adapter.uploadProductImage({ connection, externalStoreId: '555', barCode: 'B1', file: { buffer: Buffer.from([1, 2, 3]), contentType: 'image/png', filename: 'B1.png' } });
  assert.deepEqual(result, { mediaPath: '/pic/a.png', externalStoreId: '555', barCode: 'B1', picNum: 1 });
  assert.equal(seen.url.pathname, '/zk/itemPic/uploadItemPic');
  assert.equal(seen.url.searchParams.get('merchantId'), '9');
  // ZKONG rejects the lowercase `barcode` name with code 11111.
  assert.equal(seen.url.searchParams.get('barCode'), 'B1');
  assert.equal(seen.url.searchParams.get('barcode'), null);
  assert.equal(seen.headers['Content-Type'], undefined);
  assert.equal(seen.file.size, 3);
  await assert.rejects(adapter.uploadProductImage({ connection, externalStoreId: '555', barCode: 'B1', file: { buffer: Buffer.alloc(0) } }), { code: 'ZKONG_MEDIA_FILE_MISSING' });
});

test('refreshLabels forces a redraw for the given label codes', async () => {
  const { adapter, requests } = adapterWith({ '/zk/bind/updateForceByBarCodes': () => null });
  assert.deepEqual(await adapter.refreshLabels({ connection, externalStoreId: '555', labels: [{ displayCode: 'T1' }, { displayCode: 'T2' }] }), { refreshed: 2 });
  assert.deepEqual(requests[0].body, { storeId: 555, barCodeList: ['T1', 'T2'] });
  assert.deepEqual(await adapter.refreshLabels({ connection, externalStoreId: '555', labels: [] }), { refreshed: 0 });
  assert.equal(requests.length, 1);
});

test('listLabels reads the bound item from itemBindInfos', async () => {
  const { adapter } = adapterWith({
    '/zk/bind/findBinds/1/200': () => ({ list: [
      { priceTagCode: 'TAG1', itemBindInfos: [{ itemBarCode: 'B1', itemTitle: 'Uno' }] },
      { priceTagCode: 'TAG2', itemBindInfos: [] },
    ] }),
  });
  assert.deepEqual(await adapter.listLabels({ connection, externalStoreId: '555' }), [
    { displayCode: 'TAG1', productExternalId: 'B1', productTitle: 'Uno' },
    { displayCode: 'TAG2', productExternalId: null, productTitle: null },
  ]);
});

test('listLabels preserves multiproduct state rather than treating it as a single binding', async () => {
  const { adapter } = adapterWith({
    '/zk/bind/findBinds/1/200': () => ({ list: [
      { priceTagCode: 'TAG1', itemBindInfos: [{ itemBarCode: 'B1' }, { itemBarCode: 'B2' }] },
      { priceTagCode: 'TAG2', itemBindInfos: [{ itemBarCode: 'B3' }, {}] },
    ] }),
  });
  const labels = await adapter.listLabels({ connection, externalStoreId: '555' });
  assert.deepEqual(labels.map((label) => label.productExternalIds), [['B1', 'B2'], ['B3', null]]);
});

function createMemoryPrisma() {
  const tables = { eslProviders: [], eslConnections: [], stores: [], eslStoreMappings: [], products: [], labels: [], productLabelBindings: [], eslConnectionAuditLogs: [], eslResourceMappings: [] };
  const matches = (row, where = {}) => Object.entries(where).every(([key, value]) => {
    if (key === 'OR') return value.some((clause) => matches(row, clause));
    if (value && typeof value === 'object' && 'in' in value) return value.in.includes(row[key]);
    return row[key] === value;
  });
  const model = (name, defaults = {}) => ({
    async create({ data }) { const row = { ...defaults, ...data }; tables[name].push(row); return row; },
    async findFirst({ where }) { return tables[name].find((row) => matches(row, where)) ?? null; },
    async findMany({ where }) { return tables[name].filter((row) => matches(row, where)); },
    async update({ where, data }) {
      const row = tables[name].find((candidate) => matches(candidate, where));
      Object.assign(row, data);
      return row;
    },
  });
  const provider = { id: 'p1', code: 'zkong', adapter_key: 'zkong', active: true };
  return {
    tables,
    eslProviders: {
      async findUnique({ where }) { return where.code === 'zkong' ? provider : null; },
      async create({ data }) {
        if (tables.eslProviders.some((row) => row.code === data.code)) throw Object.assign(new Error('dup'), { code: 'P2002' });
        tables.eslProviders.push(data);
        return data;
      },
    },
    companies: { async findFirst({ where }) { return where.id === 'co1' ? { id: 'co1' } : null; } },
    eslConnections: {
      ...model('eslConnections', { secret_version: 1, config: {} }),
      async findUnique({ where: { id_company_id: key } }) {
        const row = tables.eslConnections.find((c) => c.id === key.id && c.company_id === key.company_id);
        return row ? { ...row, EslProviders: provider } : null;
      },
      async update({ where: { id_company_id: key }, data }) {
        return Object.assign(tables.eslConnections.find((c) => c.id === key.id), data);
      },
      async findMany({ where }) {
        return tables.eslConnections.filter((c) => matches(c, where)).map((c) => ({ ...c, EslProviders: provider }));
      },
    },
    stores: {
      ...model('stores'),
      async upsert({ where: { company_id_code: key }, create }) {
        let row = tables.stores.find((s) => s.company_id === key.company_id && s.code === key.code);
        if (!row) { row = create; row.code = key.code; tables.stores.push(row); }
        return row;
      },
    },
    eslStoreMappings: model('eslStoreMappings', { status: 'active' }),
    products: model('products'),
    labels: model('labels'),
    productLabelBindings: model('productLabelBindings'),
    eslConnectionAuditLogs: model('eslConnectionAuditLogs'),
    eslResourceMappings: {
      async upsert({ where: { connection_id_resource_type_local_id_external_store_id: key }, create, update }) {
        const row = tables.eslResourceMappings.find((m) => m.connection_id === key.connection_id && m.resource_type === key.resource_type && m.local_id === key.local_id);
        if (row) return Object.assign(row, update);
        tables.eslResourceMappings.push(create);
        return create;
      },
    },
  };
}

function createService() {
  const prisma = createMemoryPrisma();
  const secrets = new Map();
  const secretStore = {
    async save({ connectionId, secret }) { secrets.set(connectionId, secret); return { secretVersion: 2 }; },
    async load({ connectionId }) { return secrets.get(connectionId) ?? null; },
  };
  const fake = {
    adapterKey: 'zkong', simulated: false,
    externalProductId: (product) => product.gtin || product.sku,
    testConnection: async () => ({ status: 'ready' }),
    listStores: async () => [{ externalId: '555', name: 'Tienda', enabled: true }],
    listProducts: async () => [
      { externalId: 'B1', sku: 'S1', title: 'Uno', price: 3 },
      { externalId: 'B2', sku: 'S2', title: 'Dos', price: -1 },
    ],
    listLabels: async () => [
      { displayCode: 'TAG1', productExternalId: 'B1', productTitle: 'Uno' },
      { displayCode: 'TAG2', productExternalId: null, productTitle: null },
    ],
  };
  const registry = { list: () => [fake] };
  return { prisma, secrets, fake, service: createProvisioningService({ prisma, secretStore, registry }) };
}

test('label inventory refuses incomplete paging instead of claiming absence', async () => {
  const { createZkongAdapter } = require('../src/adapters/zkong/zkong-adapter');
  const adapter = createZkongAdapter({ loadCredentials: async () => ({}),
    cache: { get: async () => ({ baseUrl: 'https://esl-eu.zkong.com', token: 'test', language: 'en' }) },
    fetcher: async () => ({ ok: true, status: 200, json: async () => ({ success: true, data: { totalPage: 2, list: [{ priceTagCode: 'T' }] } }) }),
  });
  await assert.rejects(adapter.listLabels({ connection: { id: 'connection' }, externalStoreId: '1', maxPages: 1 }), { code: 'PROVIDER_INVENTORY_INCOMPLETE' });
});

test('createConnection stores the secret, activates the connection and audits without leaking the password', async () => {
  const { prisma, secrets, service } = createService();
  const created = await service.createConnection({ companyId: 'co1', providerCode: 'zkong', name: 'Live', config: { account: 'a' }, password: 'pw', actor: { id: 'u1', role: 'platform_admin' } });
  assert.equal(created.test.status, 'ready');
  assert.deepEqual(secrets.get(created.id), { password: 'pw' });
  assert.equal(prisma.tables.eslConnections[0].status, 'active');
  assert.ok(!JSON.stringify(prisma.tables.eslConnectionAuditLogs).includes('pw'));
  await assert.rejects(service.createConnection({ companyId: 'other', providerCode: 'zkong', name: 'x', password: 'pw' }), { code: 'COMPANY_NOT_FOUND' });
  await assert.rejects(service.createConnection({ companyId: 'co1', providerCode: 'nope', name: 'x', password: 'pw' }), { code: 'PROVIDER_NOT_FOUND' });
});

test('new ECL providers can be registered for installed real adapters only', async () => {
  const { prisma, service } = createService();
  assert.deepEqual(service.listAdapters().map((a) => a.adapterKey), ['zkong']);
  const created = await service.registerProvider({ code: 'zkong-eu', displayName: 'ZKONG EU', adapterKey: 'zkong' });
  assert.equal(created.enabled, true);
  assert.equal(prisma.tables.eslProviders.length, 1);
  await assert.rejects(service.registerProvider({ code: 'zkong-eu', displayName: 'x', adapterKey: 'zkong' }), { code: 'PROVIDER_ALREADY_EXISTS' });
  await assert.rejects(service.registerProvider({ code: 'acme', displayName: 'Acme', adapterKey: 'acme' }), { code: 'ADAPTER_NOT_INSTALLED' });
});

test('listConnections hides secrets and updateCredentials keeps or replaces the stored password', async () => {
  const { prisma, secrets, service } = createService();
  const { id } = await service.createConnection({ companyId: 'co1', providerCode: 'zkong', name: 'Live', config: { account: 'a' }, password: 'pw' });
  const listed = await service.listConnections({ companyId: 'co1' });
  assert.equal(listed[0].account, 'a');
  assert.ok(!JSON.stringify(listed).includes('pw'));

  await service.updateCredentials({ companyId: 'co1', connectionId: id, account: 'b', actor: { id: 'u1', role: 'platform_admin' } });
  assert.equal(prisma.tables.eslConnections[0].config.account, 'b');
  assert.deepEqual(secrets.get(id), { password: 'pw' });

  await service.updateCredentials({ companyId: 'co1', connectionId: id, password: 'new-pw' });
  assert.deepEqual(secrets.get(id), { password: 'new-pw' });
  assert.ok(!JSON.stringify(prisma.tables.eslConnectionAuditLogs).includes('new-pw'));
});

test('mapStore is idempotent and importStore mirrors catalogue, labels and bindings', async () => {
  const { prisma, service } = createService();
  const { id } = await service.createConnection({ companyId: 'co1', providerCode: 'zkong', name: 'Live', config: { account: 'a' }, password: 'pw' });
  await assert.rejects(service.mapStore({ companyId: 'co1', connectionId: id, externalStoreId: '999' }), { code: 'EXTERNAL_STORE_NOT_FOUND' });

  const first = await service.mapStore({ companyId: 'co1', connectionId: id, externalStoreId: '555' });
  const again = await service.mapStore({ companyId: 'co1', connectionId: id, externalStoreId: '555' });
  assert.equal(first.storeId, again.storeId);
  assert.equal(prisma.tables.eslStoreMappings.length, 1);

  const stats = await service.importStore({ companyId: 'co1', connectionId: id, storeId: first.storeId });
  assert.deepEqual(stats, { products: { created: 1, updated: 0, skipped: 1 }, labels: { created: 2, existing: 0 }, bindings: 1 });
  assert.deepEqual(prisma.tables.labels.map((l) => [l.display_code, l.status]), [['TAG1', 'bound'], ['TAG2', 'available']]);
  assert.equal(prisma.tables.productLabelBindings[0].status, 'active');
  assert.deepEqual(prisma.tables.eslResourceMappings.map((m) => [m.resource_type, m.external_id, m.external_store_id, m.local_id === prisma.tables.products[0].id]), [['product', 'B1', '555', true]]);
  assert.match(prisma.tables.eslResourceMappings[0].metadata.fingerprint, /^[0-9a-f]{64}$/);

  const rerun = await service.importStore({ companyId: 'co1', connectionId: id, storeId: first.storeId });
  assert.deepEqual(rerun, { products: { created: 0, updated: 1, skipped: 1 }, labels: { created: 0, existing: 2 }, bindings: 0 });
  await assert.rejects(service.importStore({ companyId: 'co1', connectionId: id, storeId: 'unmapped' }), { code: 'STORE_MAPPING_MISSING' });
});

test('importStore rejects a remote combo before writing catalogue or label data', async () => {
  const { prisma, fake, service } = createService();
  const { id } = await service.createConnection({ companyId: 'co1', providerCode: 'zkong', name: 'Live', config: {}, password: 'pw' });
  const { storeId } = await service.mapStore({ companyId: 'co1', connectionId: id, externalStoreId: '555' });
  fake.listLabels = async () => [{ displayCode: 'TAG1', productExternalId: 'B1', productExternalIds: ['B1', 'B2'] }];
  await assert.rejects(service.importStore({ companyId: 'co1', connectionId: id, storeId }), { code: 'PROVIDER_MULTIPRODUCT_UNSUPPORTED' });
  assert.equal(prisma.tables.products.length, 0);
  assert.equal(prisma.tables.labels.length, 0);
  assert.equal(prisma.tables.productLabelBindings.length, 0);
});

test('reconciliation leaves a single binding unresolved when the provider reports a combo', async () => {
  const { createReconciliationService } = require('../src/production/reconciliation.service');
  for (const type of ['bind', 'unbind']) {
    const operation = { operationId: 'op', bindingId: 'binding', labelId: 'label', type, productId: 'product',
      sku: 'B1', connectionId: 'connection', connectionStatus: 'active', providerEnabled: true,
      externalStoreId: '555', displayCode: 'TAG1', adapterKey: 'zkong' };
    const database = { query: async () => ({ rows: [operation] }) };
    const adapter = { adapterKey: 'zkong', simulated: false, externalProductId: () => 'B1',
      listLabels: async () => [{ displayCode: 'TAG1', productExternalId: 'B1', productExternalIds: ['B1', 'B2'] }] };
    const service = createReconciliationService({ database, registry: { list: () => [adapter] }, graceMs: 0 });
    const result = await service.reconcile({ companyId: 'co1', operationId: 'op' });
    assert.equal(result.unresolved, 1);
    assert.equal(result.confirmed, 0);
    assert.equal(result.released, 0);
    assert.equal(result.details[0].reason, 'PROVIDER_STATE_CONFLICT');
  }
});

test('external stores can share a canonical company store without creating duplicates', async () => {
  const { prisma, service } = createService();
  prisma.tables.stores.push({ id: 'canonical-store', company_id: 'co1', code: 'DAMAS-CENTRO', name: 'Centro', status: 'active' });
  const first = await service.createConnection({ companyId: 'co1', providerCode: 'zkong', name: 'A', config: {}, password: 'a' });
  const second = await service.createConnection({ companyId: 'co1', providerCode: 'zkong', name: 'B', config: {}, password: 'b' });
  for (const connectionId of [first.id, second.id]) {
    const mapped = await service.mapStore({ companyId: 'co1', connectionId, externalStoreId: '555', storeId: 'canonical-store' });
    assert.equal(mapped.storeId, 'canonical-store');
  }
  assert.equal(prisma.tables.stores.length, 1);
  assert.equal(prisma.tables.eslStoreMappings.length, 2);
  await assert.rejects(service.mapStore({ companyId: 'co1', connectionId: first.id, externalStoreId: '555', storeId: 'another-store' }), { code: 'STORE_MAPPING_ALREADY_ASSIGNED' });
});

test('testing a disabled connection does not silently re-enable it', async () => {
  const { prisma, service } = createService();
  const connection = await service.createConnection({ companyId: 'co1', providerCode: 'zkong', name: 'Disabled', config: {}, password: 'a' });
  await service.setConnectionState({ companyId: 'co1', connectionId: connection.id, enabled: false });
  await service.testConnection({ companyId: 'co1', connectionId: connection.id });
  assert.equal(prisma.tables.eslConnections[0].status, 'disabled');
  await service.setConnectionState({ companyId: 'co1', connectionId: connection.id, enabled: true });
  assert.equal(prisma.tables.eslConnections[0].status, 'active');
});
