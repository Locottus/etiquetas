'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const XLSX = require('xlsx');

const { createProvisioningService } = require('../src/production/provisioning.service');
const { parseProductRows, parseLabelRows, parseAmount, buildTemplate } = require('../src/production/spreadsheet-import');

const csv = (text) => Buffer.from(text, 'utf8');
function xlsx(rows) {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), 'Hoja1');
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
}

test('parseAmount accepts dot and comma decimals and currency symbols', () => {
  assert.equal(parseAmount(12.5), 12.5);
  assert.equal(parseAmount('12,50'), 12.5);
  assert.equal(parseAmount('1.234,50'), 1234.5);
  assert.equal(parseAmount('Q 1,234.50'), 1234.5);
  assert.ok(Number.isNaN(parseAmount('abc')));
});

test('product rows accept Spanish headers, report row-level errors and drop duplicates', () => {
  const result = parseProductRows(xlsx([
    ['Código de barras', 'SKU', 'Nombre', 'Precio', 'Precio original', 'custFeature1'],
    ['7501', 'S1', 'Leche', '10,5', 12, 'x'],
    ['', '', 'Sin código', 3, '', ''],
    ['7501', '', 'Repetido', 3, '', ''],
    ['7502', '', '', 3, '', ''],
    ['7503', '', 'Precio malo', 'gratis', '', ''],
    ['7504', '', 'Solo gtin', 4, '', ''],
  ]), { maxRows: 100 });
  assert.equal(result.totalRows, 6);
  assert.deepEqual(result.products.map((p) => [p.code, p.price, p.sku]), [['7501', 10.5, 'S1'], ['7504', 4, '7504']]);
  assert.deepEqual(result.products[0].custFeatures, { custFeature1: 'x' });
  assert.deepEqual(result.errors.map((e) => [e.row, e.code]), [[3, 'CODE_REQUIRED'], [4, 'CODE_DUPLICATED'], [5, 'TITLE_REQUIRED'], [6, 'PRICE_INVALID']]);
});

test('files without the required columns, empty files and oversized files are rejected', () => {
  assert.throws(() => parseProductRows(csv('nombre,precio\nA,1\n'), { maxRows: 10 }), { code: 'IMPORT_FILE_MISSING_CODE' });
  assert.throws(() => parseProductRows(csv('sku,precio\nA,1\n'), { maxRows: 10 }), { code: 'IMPORT_FILE_MISSING_TITLE' });
  assert.throws(() => parseProductRows(csv('sku,title\nA,x\n'), { maxRows: 10 }), { code: 'IMPORT_FILE_MISSING_PRICE' });
  assert.throws(() => parseProductRows(Buffer.alloc(0), { maxRows: 10 }), { code: 'IMPORT_FILE_EMPTY' });
  assert.throws(() => parseProductRows(csv('sku,title,price\nA,x,1\nB,y,2\n'), { maxRows: 1 }), { code: 'IMPORT_FILE_TOO_MANY_ROWS' });
});

test('label rows validate codes and duplicates; the downloadable templates are readable by the parser', () => {
  const result = parseLabelRows(csv('etiqueta\n869427883\n\n869427883\nbad code!\n845109994\n'), { maxRows: 10 });
  assert.deepEqual(result.labels.map((l) => l.displayCode), ['869427883', '845109994']);
  assert.deepEqual(result.errors.map((e) => e.code).sort(), ['LABEL_CODE_INVALID', 'LABEL_DUPLICATED']);
  assert.equal(parseLabelRows(buildTemplate('labels'), { maxRows: 10 }).labels.length, 2);
  assert.equal(parseProductRows(buildTemplate('products'), { maxRows: 10 }).products.length, 1);
});

function createService({ publishFails = false } = {}) {
  const tables = { products: [], labels: [], eslStoreMappings: [{ connection_id: 'c1', company_id: 'co1', store_id: 's1', external_id: '555', status: 'active' }], eslConnectionAuditLogs: [], eslResourceMappings: [] };
  const matches = (row, where = {}) => Object.entries(where).every(([key, value]) => {
    if (key === 'OR') return value.some((clause) => matches(row, clause));
    if (value && typeof value === 'object' && 'in' in value) return value.in.includes(row[key]);
    return row[key] === value;
  });
  const model = (name) => ({
    async create({ data }) { tables[name].push({ ...data }); return data; },
    async createMany({ data }) { tables[name].push(...data.map((row) => ({ ...row }))); },
    async findFirst({ where }) { return tables[name].find((row) => matches(row, where)) ?? null; },
    async findMany({ where }) { return tables[name].filter((row) => matches(row, where)); },
    async update({ where, data }) { return Object.assign(tables[name].find((row) => matches(row, where)), data); },
  });
  const prisma = {
    tables,
    eslConnections: { async findUnique() { return { id: 'c1', company_id: 'co1', secret_version: 1, config: {}, EslProviders: { adapter_key: 'zkong' } }; } },
    eslStoreMappings: model('eslStoreMappings'),
    products: model('products'),
    labels: model('labels'),
    eslConnectionAuditLogs: model('eslConnectionAuditLogs'),
    eslResourceMappings: {
      async upsert({ where: { connection_id_resource_type_local_id_external_store_id: key }, create, update }) {
        const row = tables.eslResourceMappings.find((mapping) => mapping.local_id === key.local_id && mapping.connection_id === key.connection_id && mapping.external_store_id === key.external_store_id);
        if (row) return Object.assign(row, update);
        tables.eslResourceMappings.push(create);
        return create;
      },
    },
  };
  const published = [];
  const adapter = {
    adapterKey: 'zkong', simulated: false,
    externalProductId: (product) => product.gtin || product.sku,
    async publishProducts({ products }) {
      if (publishFails) return { published: [], failed: [{ externalIds: products.map((p) => p.gtin), errorCode: 'ZKONG_TIMEOUT' }] };
      published.push(...products.map((p) => p.gtin));
      return { published: products.map((p) => p.gtin), failed: [] };
    },
  };
  return { tables, published, service: createProvisioningService({ prisma, secretStore: {}, registry: { list: () => [adapter] } }) };
}

const base = { companyId: 'co1', connectionId: 'c1', storeId: 's1', actor: { id: 'u1', role: 'platform_admin' }, correlationId: 'k' };
const catalogue = csv('gtin,sku,title,price\n7501,S1,Leche,10\n7502,S2,Pan,5\nmal,,,\n');

test('product preview classifies rows and writes nothing', async () => {
  const { tables, published, service } = createService();
  const summary = await service.importProductsFile({ ...base, buffer: catalogue, commit: false, sync: true });
  assert.equal(summary.mode, 'preview');
  assert.deepEqual([summary.totalRows, summary.valid, summary.created, summary.updated, summary.errors], [3, 2, 2, 0, 1]);
  assert.equal(summary.sample[0].action, 'create');
  assert.equal(tables.products.length, 0);
  assert.equal(published.length, 0);
  assert.equal(tables.eslConnectionAuditLogs.length, 0);
});

test('product commit creates, updates and skips unchanged rows, publishes in batches and records fingerprints', async () => {
  const { tables, published, service } = createService();
  const first = await service.importProductsFile({ ...base, buffer: catalogue, commit: true, sync: true });
  assert.deepEqual([first.created, first.updated, first.unchanged], [2, 0, 0]);
  assert.deepEqual(first.providerSync, { requested: true, published: 2, failed: 0, errorCodes: [] });
  assert.equal(tables.products.length, 2);
  assert.deepEqual(published, ['7501', '7502']);
  assert.equal(tables.eslResourceMappings.length, 2);
  assert.ok(tables.eslResourceMappings[0].metadata.fingerprint);

  const again = await service.importProductsFile({ ...base, buffer: csv('gtin,sku,title,price\n7501,S1,Leche,12\n7502,S2,Pan,5\n'), commit: true, sync: false });
  assert.deepEqual([again.created, again.updated, again.unchanged], [0, 1, 1]);
  assert.equal(tables.products.find((p) => p.gtin === '7501').price, 12);
  assert.equal(again.providerSync.requested, false);
  assert.equal(tables.eslConnectionAuditLogs.at(-1).event_type, 'products_file_imported');
});

test('a provider failure is reported but the local import is kept', async () => {
  const { tables, service } = createService({ publishFails: true });
  const summary = await service.importProductsFile({ ...base, buffer: catalogue, commit: true, sync: true });
  assert.equal(tables.products.length, 2);
  assert.deepEqual([summary.providerSync.published, summary.providerSync.failed, summary.providerSync.errorCodes], [0, 2, ['ZKONG_TIMEOUT']]);
  assert.equal(tables.eslResourceMappings.length, 0);
});

test('label import registers new labels as available and reports existing ones', async () => {
  const { tables, service } = createService();
  tables.labels.push({ id: 'l0', connection_id: 'c1', display_code: 'T1', status: 'bound' });
  const file = csv('etiqueta\nT1\nT2\nT3\n');
  const preview = await service.importLabelsFile({ ...base, buffer: file, commit: false });
  assert.deepEqual([preview.created, preview.existing, tables.labels.length], [2, 1, 1]);
  const done = await service.importLabelsFile({ ...base, buffer: file, commit: true });
  assert.deepEqual([done.created, done.existing], [2, 1]);
  assert.deepEqual(tables.labels.map((l) => [l.display_code, l.status]), [['T1', 'bound'], ['T2', 'available'], ['T3', 'available']]);
});

test('file imports require a mapped store and surface invalid files as client errors', async () => {
  const { service } = createService();
  await assert.rejects(service.importProductsFile({ ...base, storeId: 'other', buffer: catalogue, commit: false }), { code: 'STORE_MAPPING_MISSING' });
  await assert.rejects(service.importLabelsFile({ ...base, buffer: csv('nada\n1\n'), commit: false }), { code: 'IMPORT_FILE_MISSING_LABEL_CODE', status: 400 });
});

test('price changes route publication and refresh independently to every mapped connection', async () => {
  const calls = [];
  let failing = false;
  const product = { id: 'product', company_id: 'company', store_id: 'store', sku: 'SKU', price: 1 };
  const mappings = ['account-a', 'account-b'].map((connection_id) => ({ connection_id, store_id: 'store', external_id: connection_id }));
  const prisma = {
    products: { findFirst: async () => product, update: async ({ data }) => Object.assign(product, data) },
    eslStoreMappings: { findMany: async () => mappings },
    eslConnections: { findUnique: async ({ where }) => ({ id: where.id_company_id.id, company_id: 'company', status: 'active', EslProviders: { active: true, capabilities: { products: true }, adapter_key: where.id_company_id.id } }) },
    productLabelBindings: { findMany: async ({ where }) => [{ label_id: where.connection_id, metadata: { externalStoreId: where.connection_id, externalLabelId: `external-${where.connection_id}` } }] },
    labels: { findMany: async ({ where }) => [{ id: where.connection_id, display_code: 'SAME-CODE' }] },
    eslConnectionAuditLogs: { create: async () => ({}) },
  };
  const registry = { list: () => mappings.map((mapping) => ({
    adapterKey: mapping.connection_id, capabilities: { products: true },
    publishProduct: async ({ connection, product }) => {
      calls.push(['publish', connection.id, product.price]);
      if (failing && connection.id === 'account-a') throw Object.assign(new Error('offline'), { code: 'OFFLINE' });
      return { externalId: product.sku };
    },
    refreshLabels: async ({ connection, labels }) => { calls.push(['refresh', connection.id, labels]); return { refreshed: labels.length }; },
  })) };
  const service = createProvisioningService({ prisma, registry });
  const first = await service.updateProductPrice({ companyId: 'company', productId: 'product', price: 2 });
  assert.equal(first.providerSync, 'synced');
  assert.equal(first.refreshedLabels, 2);
  assert.deepEqual(calls.filter(([kind]) => kind === 'refresh'), [
    ['refresh', 'account-a', [{ displayCode: 'external-account-a' }]],
    ['refresh', 'account-b', [{ displayCode: 'external-account-b' }]],
  ]);
  failing = true;
  const partial = await service.updateProductPrice({ companyId: 'company', productId: 'product', price: 3 });
  assert.equal(partial.providerSync, 'partial');
  assert.deepEqual(partial.targets.map((target) => target.status), ['failed', 'synced']);
  product.store_id = null;
  assert.equal((await service.updateProductPrice({ companyId: 'company', productId: 'product', price: 4 })).targets.length, 2);
});
