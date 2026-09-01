const multer = require('multer');

const SPREADSHEET_MAX_FILE_BYTES = Number(process.env.IMPORT_MAX_FILE_MB || process.env.LABEL_IMPORT_MAX_FILE_MB || 15) * 1024 * 1024;
const SPREADSHEET_MAX_ROWS = Number(process.env.IMPORT_MAX_ROWS || process.env.LABEL_IMPORT_MAX_ROWS || 20000);
const SPREADSHEET_PREVIEW_ROWS = 10;
const ALLOWED_EXTENSIONS = new Set(['.xlsx', '.xls', '.csv']);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: SPREADSHEET_MAX_FILE_BYTES, files: 1, fields: 10 },
  fileFilter(req, file, callback) {
    const name = String(file.originalname || '').toLowerCase();
    const extension = name.slice(name.lastIndexOf('.'));

    if (!ALLOWED_EXTENSIONS.has(extension)) {
      const error = new Error('Only .xlsx, .xls or .csv files are allowed.');
      error.code = 'IMPORT_FILE_TYPE_NOT_ALLOWED';
      return callback(error);
    }

    return callback(null, true);
  }
}).single('file');

function receiveSpreadsheetFile(req, res, next) {
  upload(req, res, (error) => {
    if (!error) {
      return next();
    }

    const isTooLarge = error.code === 'LIMIT_FILE_SIZE';

    return res.status(isTooLarge ? 413 : 400).json({
      success: false,
      error: {
        code: isTooLarge ? 'IMPORT_FILE_TOO_LARGE' : (error.code || 'IMPORT_FILE_INVALID'),
        message: isTooLarge
          ? `The file exceeds the maximum size of ${Math.round(SPREADSHEET_MAX_FILE_BYTES / (1024 * 1024))} MB.`
          : (error.message || 'Unable to read the uploaded file.')
      },
      requestId: req.requestId
    });
  });
}

function parseBooleanFlag(value, defaultValue = false) {
  if (value === undefined || value === null || value === '') {
    return defaultValue;
  }

  const text = String(value).trim().toLowerCase();
  return text === 'true' || text === '1' || text === 'yes';
}

module.exports = {
  receiveSpreadsheetFile,
  parseBooleanFlag,
  SPREADSHEET_MAX_FILE_BYTES,
  SPREADSHEET_MAX_ROWS,
  SPREADSHEET_PREVIEW_ROWS
};
