const test = require('node:test');
const assert = require('node:assert/strict');
const XLSX = require('xlsx');

const { parseSpreadsheetToRows } = require('../src/modules/labels/label-import');

function buildWorkbookBuffer(rows, bookType = 'xlsx') {
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Etiquetas');
  return XLSX.write(workbook, { type: 'buffer', bookType });
}

test('parseSpreadsheetToRows reads the first worksheet of an xlsx buffer', () => {
  const buffer = buildWorkbookBuffer([
    { productCode: '816753723', itemTitle: 'ESL 2.9 BWRY', price: '157.90' },
    { productCode: '816753724', itemTitle: 'ESL 4.2 BWRY', price: '210.00' }
  ]);

  const { rows, headers, sheetName } = parseSpreadsheetToRows(buffer);

  assert.equal(sheetName, 'Etiquetas');
  assert.equal(rows.length, 2);
  assert.deepEqual(headers, ['productCode', 'itemTitle', 'price']);
  assert.equal(rows[0].productCode, '816753723');
  assert.equal(rows[1].itemTitle, 'ESL 4.2 BWRY');
});

test('parseSpreadsheetToRows accepts csv buffers and productCode aliases', () => {
  const buffer = Buffer.from('code,name,price\n816753723,ESL 2.9,157.90\n', 'utf8');

  const { rows } = parseSpreadsheetToRows(buffer);

  assert.equal(rows.length, 1);
  assert.equal(rows[0].code, 816753723);
});

test('parseSpreadsheetToRows rejects files without a product code column', () => {
  const buffer = buildWorkbookBuffer([{ nombre: 'sin codigo', price: '10' }]);

  assert.throws(
    () => parseSpreadsheetToRows(buffer),
    (error) => error.code === 'IMPORT_FILE_MISSING_PRODUCT_CODE'
  );
});

test('parseSpreadsheetToRows enforces the maximum row limit', () => {
  const rows = Array.from({ length: 5 }, (_, index) => ({ productCode: `code-${index}` }));
  const buffer = buildWorkbookBuffer(rows);

  assert.throws(
    () => parseSpreadsheetToRows(buffer, { maxRows: 3 }),
    (error) => error.code === 'IMPORT_FILE_TOO_MANY_ROWS'
  );
});

test('parseSpreadsheetToRows rejects empty payloads', () => {
  assert.throws(
    () => parseSpreadsheetToRows(Buffer.alloc(0)),
    (error) => error.code === 'IMPORT_FILE_EMPTY'
  );
});

test('parseSpreadsheetToRows rejects unreadable payloads', () => {
  assert.throws(
    () => parseSpreadsheetToRows(Buffer.from('not-a-spreadsheet-at-all', 'utf8')),
    (error) => ['IMPORT_FILE_EMPTY', 'IMPORT_FILE_UNREADABLE', 'IMPORT_FILE_MISSING_PRODUCT_CODE'].includes(error.code)
  );
});
