function spreadsheetError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

/**
 * Parses an uploaded .xlsx/.xls/.csv buffer into raw row objects using the first worksheet.
 * Header names are kept verbatim so each module can resolve its own column aliases.
 */
function parseSpreadsheetToRows(buffer, options = {}) {
  const {
    maxRows = 20000,
    requiredColumnAliases = [],
    requiredColumnLabel = 'Product Code'
  } = options;

  if (!buffer || buffer.length === 0) {
    throw spreadsheetError('IMPORT_FILE_EMPTY', 'The uploaded file is empty.');
  }

  const XLSX = require('xlsx');

  let workbook;
  try {
    workbook = XLSX.read(buffer, { type: 'buffer' });
  } catch (error) {
    throw spreadsheetError('IMPORT_FILE_UNREADABLE', `Unable to read the file. Use a valid .xlsx, .xls or .csv (${error.message}).`);
  }

  const sheetName = workbook.SheetNames?.[0];
  if (!sheetName) {
    throw spreadsheetError('IMPORT_FILE_EMPTY', 'The file does not contain any worksheet.');
  }

  const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { defval: '' });

  if (rows.length === 0) {
    throw spreadsheetError('IMPORT_FILE_EMPTY', 'The file does not contain rows to import.');
  }

  if (rows.length > maxRows) {
    throw spreadsheetError('IMPORT_FILE_TOO_MANY_ROWS', `The file has ${rows.length} rows and the limit is ${maxRows}. Split it into smaller files.`);
  }

  const headers = Object.keys(rows[0] || {});

  if (requiredColumnAliases.length > 0) {
    const normalizedAliases = new Set(requiredColumnAliases.map((alias) => alias.toLowerCase()));
    const hasRequiredColumn = headers.some((header) => normalizedAliases.has(String(header).trim().toLowerCase()));

    if (!hasRequiredColumn) {
      throw spreadsheetError(
        'IMPORT_FILE_MISSING_PRODUCT_CODE',
        `${requiredColumnLabel} column not found. Use one of: ${requiredColumnAliases.join(', ')}.`
      );
    }
  }

  return { rows, headers, sheetName };
}

const SPREADSHEET_IMPORT_ERROR_CODES = new Set([
  'IMPORT_FILE_EMPTY',
  'IMPORT_FILE_UNREADABLE',
  'IMPORT_FILE_TOO_MANY_ROWS',
  'IMPORT_FILE_MISSING_PRODUCT_CODE',
  'EMPRESA_NOT_FOUND'
]);

module.exports = { parseSpreadsheetToRows, spreadsheetError, SPREADSHEET_IMPORT_ERROR_CODES };
