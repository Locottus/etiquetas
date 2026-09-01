const test = require('node:test');
const assert = require('node:assert/strict');
const XLSX = require('xlsx');

const { parseSpreadsheetToRows } = require('../src/shared/spreadsheet');
const { previewArticuloImportRows, IMPORT_PRODUCT_CODE_ALIASES } = require('../src/modules/articulos/articulo.service');

const EMPRESA_ID = '11111111-1111-1111-1111-111111111111';

function buildWorkbookBuffer(rows) {
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Items');
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
}

test('parseSpreadsheetToRows accepts the product_code alias used by items', () => {
  const buffer = buildWorkbookBuffer([{ product_code: '816753723', name: 'Item uno', price: '12.50' }]);

  const { rows, sheetName } = parseSpreadsheetToRows(buffer, {
    requiredColumnAliases: IMPORT_PRODUCT_CODE_ALIASES,
    requiredColumnLabel: 'Product Code'
  });

  assert.equal(sheetName, 'Items');
  assert.equal(rows.length, 1);
  assert.equal(String(rows[0].product_code), '816753723');
});

test('parseSpreadsheetToRows rejects item files without a product code column', () => {
  const buffer = buildWorkbookBuffer([{ etiqueta: 'no-sirve-para-items', price: '10' }]);

  assert.throws(
    () => parseSpreadsheetToRows(buffer, { requiredColumnAliases: IMPORT_PRODUCT_CODE_ALIASES }),
    (error) => error.code === 'IMPORT_FILE_MISSING_PRODUCT_CODE'
  );
});

test('previewArticuloImportRows normalizes aliases and drops rows without product code', () => {
  const normalized = previewArticuloImportRows(
    [
      { product_code: '816753723', name: 'Item uno', original_price: '99.90', sku: 'SKU-1' },
      { name: 'fila sin codigo', price: '10' },
      { productCode: '816753724', itemTitle: 'Item dos', price: '15.00' }
    ],
    EMPRESA_ID
  );

  assert.equal(normalized.length, 2);
  assert.equal(normalized[0].empresaId, EMPRESA_ID);
  assert.equal(normalized[0].productCode, '816753723');
  assert.equal(normalized[0].itemTitle, 'Item uno');
  assert.equal(normalized[0].productSku, 'SKU-1');
  assert.equal(normalized[1].productCode, '816753724');
});

test('previewArticuloImportRows mirrors price into originalPrice when missing', () => {
  const [normalized] = previewArticuloImportRows([{ productCode: 'A-1', price: '25.00' }], EMPRESA_ID);

  assert.equal(normalized.price, '25.00');
  assert.equal(normalized.originalPrice, '25.00');
});
