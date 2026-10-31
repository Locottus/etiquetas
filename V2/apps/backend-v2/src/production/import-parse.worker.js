'use strict';

const { parentPort, workerData } = require('node:worker_threads');
const { parseProductRows } = require('./spreadsheet-import');

try { parentPort.postMessage({ parsed: parseProductRows(Buffer.from(workerData.buffer), { maxRows: workerData.maxRows }) }); }
catch (error) { parentPort.postMessage({ error: typeof error.code === 'string' && error.code.startsWith('IMPORT_FILE_') ? error.code : 'IMPORT_FILE_UNREADABLE' }); }