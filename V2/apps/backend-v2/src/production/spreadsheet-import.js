'use strict';

const XLSX = require('xlsx');

const MAX_ERRORS_REPORTED = 100;
const CODE_PATTERN = /^[A-Za-z0-9._:-]{1,80}$/;
const LABEL_CODE_PATTERN = /^[A-Za-z0-9._:-]{1,140}$/;
const MAX_PRICE = 9999999;

class SpreadsheetError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'SpreadsheetError';
    this.code = code;
  }
}

// "Código de barras", "codigo_barras" and "CodigoBarras" all become "codigodebarras"-style keys.
const headerKey = (value) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

const PRODUCT_COLUMNS = {
  gtin: ['gtin', 'barcode', 'codigobarras', 'codigodebarras', 'ean', 'upc'],
  sku: ['sku', 'productsku', 'productcode', 'code', 'codigo', 'codigoproducto'],
  title: ['title', 'name', 'itemtitle', 'nombre', 'producto', 'nombreproducto'],
  price: ['price', 'precio'],
  originalPrice: ['originalprice', 'preciooriginal', 'precioanterior'],
  promotionText: ['promotiontext', 'promotion', 'promocion', 'description', 'descripcion'],
  unitName: ['unitname', 'unit', 'unidad'],
  attrCategory: ['attrcategory', 'categoria'],
  attrName: ['attrname', 'atributo'],
};
const LABEL_COLUMNS = {
  code: ['displaycode', 'labelcode', 'label', 'etiqueta', 'codigoetiqueta', 'code', 'codigo', 'pricetagbarcode', 'pricetagcode', 'eslbarcode'],
};

function indexColumns(headers, definition) {
  const byKey = new Map(headers.map((header) => [headerKey(header), header]));
  const columns = {};
  for (const [field, aliases] of Object.entries(definition)) {
    const match = aliases.find((alias) => byKey.has(alias));
    if (match) columns[field] = byKey.get(match);
  }
  return { columns, byKey };
}

// Reads the first worksheet of an .xlsx/.xls/.csv buffer as an array of row objects keyed by header.
function readSheet(buffer, { maxRows }) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw new SpreadsheetError('IMPORT_FILE_EMPTY', 'The uploaded file is empty.');
  let workbook;
  try {
    workbook = XLSX.read(buffer, { type: 'buffer', cellDates: false });
  } catch {
    throw new SpreadsheetError('IMPORT_FILE_UNREADABLE', 'Unable to read the file. Use a valid .xlsx, .xls or .csv file.');
  }
  const sheetName = workbook.SheetNames?.[0];
  if (!sheetName) throw new SpreadsheetError('IMPORT_FILE_EMPTY', 'The file does not contain any worksheet.');
  const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { defval: '', raw: true });
  if (rows.length === 0) throw new SpreadsheetError('IMPORT_FILE_EMPTY', 'The file does not contain rows to import.');
  if (rows.length > maxRows) {
    throw new SpreadsheetError('IMPORT_FILE_TOO_MANY_ROWS', `The file has ${rows.length} rows and the limit is ${maxRows}. Split it into smaller files.`);
  }
  return { rows, headers: Object.keys(rows[0]), sheetName };
}

const cell = (row, column) => (column === undefined ? '' : String(row[column] ?? '').trim());

// Accepts 12.5, "12.5", "12,50" and "1.234,50".
function parseAmount(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  let text = String(value ?? '').trim().replace(/[^\d.,-]/g, '');
  if (!text) return NaN;
  const lastComma = text.lastIndexOf(',');
  const lastDot = text.lastIndexOf('.');
  if (lastComma > -1 && lastDot > -1) {
    text = lastComma > lastDot ? text.replace(/\./g, '').replace(',', '.') : text.replace(/,/g, '');
  } else if (lastComma > -1) {
    text = text.replace(',', '.');
  }
  return /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : NaN;
}

function validAmount(value) {
  return Number.isFinite(value) && value >= 0 && value <= MAX_PRICE;
}

function parseProductRows(buffer, { maxRows }) {
  const { rows, headers } = readSheet(buffer, { maxRows });
  const { columns, byKey } = indexColumns(headers, PRODUCT_COLUMNS);
  if (!columns.gtin && !columns.sku) {
    throw new SpreadsheetError('IMPORT_FILE_MISSING_CODE', 'Add a code column: gtin (barcode) or sku.');
  }
  if (!columns.title) throw new SpreadsheetError('IMPORT_FILE_MISSING_TITLE', 'Add a title column (title, name or nombre).');
  if (!columns.price) throw new SpreadsheetError('IMPORT_FILE_MISSING_PRICE', 'Add a price column (price or precio).');
  const featureColumns = Array.from({ length: 12 }, (_, index) => {
    const key = `custfeature${index + 1}`;
    return byKey.has(key) ? [`custFeature${index + 1}`, byKey.get(key)] : null;
  }).filter(Boolean);

  const products = [];
  const errors = [];
  const seen = new Map();
  rows.forEach((row, index) => {
    const line = index + 2; // header is line 1
    const fail = (code, message) => errors.push({ row: line, code, message });
    const gtin = cell(row, columns.gtin);
    const sku = cell(row, columns.sku);
    const code = gtin || sku;
    if (!code) return fail('CODE_REQUIRED', 'gtin or sku is required.');
    if (!CODE_PATTERN.test(code) || (gtin && gtin.length > 40) || sku.length > 120) {
      return fail('CODE_INVALID', 'Codes may only contain letters, digits and . _ : - (max 80 characters).');
    }
    if (seen.has(code)) return fail('CODE_DUPLICATED', `The code ${code} is repeated (first seen in row ${seen.get(code)}).`);
    const title = cell(row, columns.title);
    if (!title) return fail('TITLE_REQUIRED', 'title is required.');
    if (title.length > 260) return fail('TITLE_TOO_LONG', 'title exceeds 260 characters.');
    const price = parseAmount(row[columns.price]);
    if (!validAmount(price)) return fail('PRICE_INVALID', `price must be a number between 0 and ${MAX_PRICE}.`);
    let originalPrice = null;
    if (cell(row, columns.originalPrice)) {
      originalPrice = parseAmount(row[columns.originalPrice]);
      if (!validAmount(originalPrice)) return fail('ORIGINAL_PRICE_INVALID', 'originalPrice must be a valid amount.');
    }
    let unitName = null;
    if (cell(row, columns.unitName)) {
      unitName = Number(cell(row, columns.unitName));
      if (!Number.isInteger(unitName) || unitName < 0 || unitName > 99) return fail('UNIT_INVALID', 'unitName must be a whole number between 0 and 99.');
    }
    const custFeatures = {};
    for (const [key, column] of featureColumns) {
      const value = cell(row, column);
      if (value) custFeatures[key] = value.slice(0, 200);
    }
    seen.set(code, line);
    products.push({
      row: line,
      code,
      gtin: gtin || code,
      sku: sku || code,
      title,
      price,
      originalPrice,
      promotionText: cell(row, columns.promotionText) || null,
      unitName,
      attrCategory: cell(row, columns.attrCategory).slice(0, 120) || null,
      attrName: cell(row, columns.attrName).slice(0, 120) || null,
      custFeatures,
    });
  });
  return { totalRows: rows.length, products, errors };
}

function parseLabelRows(buffer, { maxRows }) {
  const { rows, headers } = readSheet(buffer, { maxRows });
  const { columns } = indexColumns(headers, LABEL_COLUMNS);
  if (!columns.code) throw new SpreadsheetError('IMPORT_FILE_MISSING_LABEL_CODE', 'Add a label code column: etiqueta, label or displayCode.');
  const labels = [];
  const errors = [];
  const seen = new Map();
  rows.forEach((row, index) => {
    const line = index + 2;
    const code = cell(row, columns.code);
    if (!code) return errors.push({ row: line, code: 'LABEL_CODE_REQUIRED', message: 'The label code is required.' });
    if (!LABEL_CODE_PATTERN.test(code)) {
      return errors.push({ row: line, code: 'LABEL_CODE_INVALID', message: 'Label codes may only contain letters, digits and . _ : - (max 140 characters).' });
    }
    if (seen.has(code)) {
      return errors.push({ row: line, code: 'LABEL_DUPLICATED', message: `The label ${code} is repeated (first seen in row ${seen.get(code)}).` });
    }
    seen.set(code, line);
    labels.push({ row: line, displayCode: code });
  });
  return { totalRows: rows.length, labels, errors };
}

// A template that opens cleanly in Excel; the exact headers are the ones the importer prefers.
function buildTemplate(kind) {
  const sheet = kind === 'labels'
    ? [['etiqueta'], ['869427883'], ['845109994']]
    : [['gtin', 'sku', 'title', 'price', 'originalPrice', 'promotionText', 'unitName'], ['7506306244184', 'SKU-001', 'Producto de ejemplo', 12.5, 15, 'Oferta', 1]];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(sheet), kind === 'labels' ? 'etiquetas' : 'productos');
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
}

module.exports = { SpreadsheetError, parseProductRows, parseLabelRows, buildTemplate, parseAmount, MAX_ERRORS_REPORTED };
