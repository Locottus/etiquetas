const test = require('node:test');
const assert = require('node:assert/strict');

const { normalizeImportedLabelRows } = require('../src/modules/labels/label-import');

test('normalizes imported label rows and maps them to companies and stores', () => {
  const companies = [{ id: 'company-1', nombre: 'Fast-Price.com' }];
  const rows = [
    { codigo: 'FP-100', nombre: 'Etiqueta A', sku: 'SKU-100', estado: 'pendiente', empresa: 'Fast-Price.com', tienda: 'Tienda Norte' },
    { codigo: 'FP-101', nombre: 'Etiqueta B', itemBarcode: 'SKU-101', estado: 'sincronizado', company: 'Fast-Price.com', store: 'Tienda Sur' }
  ];

  const normalized = normalizeImportedLabelRows(rows, companies, 'company-default');

  assert.equal(normalized.length, 2);
  assert.equal(normalized[0].codigo, 'FP-100');
  assert.equal(normalized[0].empresaId, 'company-1');
  assert.equal(normalized[0].storeId, 'Tienda Norte');
  assert.equal(normalized[0].itemBarcode, 'SKU-100');
  assert.equal(normalized[1].empresaId, 'company-1');
  assert.equal(normalized[1].storeId, 'Tienda Sur');
});
