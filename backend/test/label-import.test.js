const test = require('node:test');
const assert = require('node:assert/strict');

const { normalizeImportedLabelRows } = require('../src/modules/labels/label-import');

test('normalizeImportedLabelRows maps extended label fields from spreadsheet rows', () => {
  const rows = [
    {
      codigo: '816753723',
      codigoZkong: '816753723',
      nombre: 'ZKONG 2.9 ESL-BWRY',
      descripcion: 'Etiqueta fisica ZKONG modelo ZKC29V',
      precio: '157.90',
      sku: '816753723',
      empresa: 'Fast-Price.com',
      tienda: 'Aldana',
      estado: 'pendiente',
      zkongStoreId: '1760015968050',
      priceTagBarCode: '816753723',
      unitName: '1',
      attrCategory: 'default',
      attrName: 'default',
      custFeature1: 'Fast-Price.com',
      custFeature2: 'Aldana'
    }
  ];

  const companies = [{ id: '11111111-1111-1111-1111-111111111111', nombre: 'Fast-Price.com' }];
  const [normalized] = normalizeImportedLabelRows(rows, companies, [], null);

  assert.equal(normalized.codigo, '816753723');
  assert.equal(normalized.codigoZkong, '816753723');
  assert.equal(normalized.nombre, 'ZKONG 2.9 ESL-BWRY');
  assert.equal(normalized.descripcion, 'Etiqueta fisica ZKONG modelo ZKC29V');
  assert.equal(normalized.precio, '157.90');
  assert.equal(normalized.itemBarcode, '816753723');
  assert.equal(normalized.empresaId, '11111111-1111-1111-1111-111111111111');
  assert.equal(normalized.storeId, 'Aldana');
  assert.equal(normalized.metadata.zkongStoreId, '1760015968050');
  assert.equal(normalized.metadata.priceTagBarCode, '816753723');
  assert.equal(normalized.metadata.unitName, 1);
  assert.equal(normalized.metadata.attrCategory, 'default');
  assert.equal(normalized.metadata.attrName, 'default');
  assert.equal(normalized.metadata.custFeature1, 'Fast-Price.com');
  assert.equal(normalized.metadata.custFeature2, 'Aldana');
});

test('normalizes imported label rows using aliases and fallback company', () => {
  const companies = [{ id: 'company-1', nombre: 'Fast-Price.com' }];
  const rows = [
    { code: 'FP-100', name: 'Etiqueta A', sku: 'SKU-100', status: 'pendiente', company: 'Fast-Price.com', store: 'Tienda Norte' },
    { etiqueta: 'FP-101', nombre: 'Etiqueta B', itemBarcode: 'SKU-101', estado: 'sincronizado', empresa: 'Fast-Price.com', tienda: 'Tienda Sur' }
  ];

  const normalized = normalizeImportedLabelRows(rows, companies, [], 'company-default');

  assert.equal(normalized.length, 2);
  assert.equal(normalized[0].codigo, 'FP-100');
  assert.equal(normalized[0].empresaId, 'company-1');
  assert.equal(normalized[0].storeId, 'Tienda Norte');
  assert.equal(normalized[0].itemBarcode, 'SKU-100');
  assert.equal(normalized[1].empresaId, 'company-1');
  assert.equal(normalized[1].storeId, 'Tienda Sur');
});

test('maps imported store by company using store name or code', () => {
  const companies = [{ id: 'company-1', nombre: 'Fast-Price.com' }];
  const stores = [
    { id: 'store-1', empresaId: 'company-1', nombre: 'Tienda Norte', codigo: 'NORTE' },
    { id: 'store-2', empresaId: 'company-1', nombre: 'Tienda Sur', codigo: 'SUR' }
  ];

  const rows = [
    { codigo: 'FP-200', empresa: 'Fast-Price.com', tienda: 'Tienda Norte' },
    { codigo: 'FP-201', empresa: 'Fast-Price.com', tienda: 'SUR' }
  ];

  const normalized = normalizeImportedLabelRows(rows, companies, stores, null);

  assert.equal(normalized[0].empresaId, 'company-1');
  assert.equal(normalized[0].tiendaId, 'store-1');
  assert.equal(normalized[0].storeId, 'Tienda Norte');

  assert.equal(normalized[1].empresaId, 'company-1');
  assert.equal(normalized[1].tiendaId, 'store-2');
  assert.equal(normalized[1].storeId, 'Tienda Sur');
});
