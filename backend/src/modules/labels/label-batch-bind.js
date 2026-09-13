/**
 * Batch Binding for Price Tags and Products
 * Processes multiple bind operations from Excel/CSV imports
 */

const { bindZkongItemPriceTag, refreshZkongPriceTags, isAlreadyBoundError } = require('../providers/provider.service');
const { upsertArticuloByEmpresaAndProductCode } = require('../articulos/articulo.repository');
const { upsertLabelByEmpresaAndProductCode } = require('./label.repository');

function asTextOrNull(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const text = String(value).trim();
  return text.length > 0 ? text : null;
}

function firstValue(row = {}, keys = []) {
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(row, key)) {
      const value = row[key];
      if (value !== null && value !== undefined && String(value).trim() !== '') {
        return value;
      }
    }
  }

  return null;
}

// Excel column aliases for batch binding
const BATCH_BIND_ALIASES = {
  productCode: ['productCode', 'code', 'itemBarcode', 'barcode'],
  priceTagCode: ['priceTagCode', 'eslBarcode', 'priceTagBarCode', 'etiqueta'],
  storeId: ['storeId', 'zkongStoreId', 'store_id'],
  shelfNum: ['shelfNum', 'shelf', 'posicion', 'location'],
  apMac: ['apMac', 'ap_mac', 'accessPoint']
};

function normalizeBindingRow(row = {}) {
  const productCode = asTextOrNull(firstValue(row, BATCH_BIND_ALIASES.productCode));
  const priceTagCode = asTextOrNull(firstValue(row, BATCH_BIND_ALIASES.priceTagCode));
  const storeId = asTextOrNull(firstValue(row, BATCH_BIND_ALIASES.storeId));
  const shelfNum = asTextOrNull(firstValue(row, BATCH_BIND_ALIASES.shelfNum));
  const apMac = asTextOrNull(firstValue(row, BATCH_BIND_ALIASES.apMac));

  return {
    productCode,
    priceTagCode,
    storeId,
    shelfNum,
    apMac,
    rowIndex: row.__rowIndex || 0
  };
}

function validateBindingRow(normalized = {}) {
  const errors = [];

  if (!normalized.productCode) {
    errors.push('Product Code is required');
  }

  if (!normalized.priceTagCode) {
    errors.push('Price Tag Code is required');
  }

  if (!normalized.storeId) {
    errors.push('Store ID is required');
  } else if (!/^\d+$/.test(String(normalized.storeId))) {
    errors.push('Store ID must be numeric');
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

/**
 * Normalize and validate binding rows from imported data
 * @param {Array} rows - Raw rows from Excel/CSV
 * @param {string} defaultStoreId - Default store ID if not specified in row
 * @returns {Object} { validRows, errors, summary }
 */
function normalizeBindingRows(rows = [], defaultStoreId = null) {
  const validRows = [];
  const errors = [];

  for (let idx = 0; idx < rows.length; idx++) {
    const row = { ...rows[idx], __rowIndex: idx + 2 }; // +2 because row 1 is header
    const normalized = normalizeBindingRow(row);

    // Use default store ID if not provided
    if (!normalized.storeId && defaultStoreId) {
      normalized.storeId = defaultStoreId;
    }

    const validation = validateBindingRow(normalized);

    if (!validation.valid) {
      errors.push({
        rowIndex: normalized.rowIndex,
        productCode: normalized.productCode,
        priceTagCode: normalized.priceTagCode,
        messages: validation.errors
      });
    } else {
      validRows.push(normalized);
    }
  }

  return {
    validRows,
    errors,
    summary: {
      totalRows: rows.length,
      validRows: validRows.length,
      errorRows: errors.length
    }
  };
}

/**
 * Execute batch binding operations
 * @param {Array} bindingRows - Validated binding rows
 * @param {Object} credentials - ZKONG credentials
 * @param {Object} options - Options { fetcher, authFn }
 * @returns {Promise<Array>} Results array with status for each binding
 */
async function executeBatchBindings(bindingRows = [], credentials = {}, options = {}) {
  const results = [];
  const empresaId = options?.empresaId || null;

  for (const row of bindingRows) {
    try {
      const bindPayload = {
        storeId: row.storeId,
        itemBarCode: row.productCode,
        priceTagCode: row.priceTagCode,
        shelfNum: row.shelfNum || null,
        apMac: row.apMac || null
      };

      let bindResult = null;
      let alreadyBound = false;

      try {
        bindResult = await bindZkongItemPriceTag(
          credentials,
          bindPayload,
          options,
          options.fetcher || null,
          options.authFn || null
        );
      } catch (bindErr) {
        if (isAlreadyBoundError(bindErr)) {
          alreadyBound = true;
          bindResult = { message: 'Binding already exists' };
        } else {
          throw bindErr;
        }
      }

      // Upsert local article and label if company context is available
      if (empresaId) {
        try {
          const articuloSaved = await upsertArticuloByEmpresaAndProductCode({
            empresaId,
            productCode: row.productCode,
            barCode: row.productCode,
            productSku: row.productCode,
            itemTitle: row.productCode,
            zkongStoreId: String(row.storeId),
            priceTagBarCode: row.priceTagCode,
            syncStatus: 'sincronizado',
            fechaSincronizacion: new Date().toISOString()
          });

          await upsertLabelByEmpresaAndProductCode({
            empresaId,
            articuloId: articuloSaved?.id || null,
            productCode: row.productCode,
            barCode: row.productCode,
            productSku: row.productCode,
            itemTitle: row.productCode,
            zkongStoreId: String(row.storeId),
            priceTagBarCode: row.priceTagCode,
            syncStatus: 'sincronizado',
            fechaSincronizacion: new Date().toISOString()
          });
        } catch {
          // non-blocking database upsert fallback
        }
      }

      // Force refresh ESL tag so screen displays immediately
      try {
        await refreshZkongPriceTags(
          credentials,
          {
            storeId: row.storeId,
            barCodeList: [row.priceTagCode]
          },
          options,
          options.fetcher || null,
          options.authFn || null
        );
      } catch {
        // non-blocking refresh warning
      }

      results.push({
        rowIndex: row.rowIndex,
        productCode: row.productCode,
        priceTagCode: row.priceTagCode,
        status: 'success',
        message: alreadyBound ? 'Binding already exists' : (bindResult?.response?.message || 'Binding successful'),
        zkongResponse: bindResult?.response || bindResult || null
      });
    } catch (error) {
      results.push({
        rowIndex: row.rowIndex,
        productCode: row.productCode,
        priceTagCode: row.priceTagCode,
        status: 'error',
        message: error?.message || 'Binding failed',
        zkongResponse: null
      });
    }
  }

  return results;
}

/**
 * Process batch binding from imported rows
 * @param {Array} rows - Raw rows from import
 * @param {string} defaultStoreId - Default store ID
 * @param {Object} credentials - ZKONG credentials
 * @param {Object} options - Options
 * @returns {Promise<Object>} { validations, results, summary }
 */
async function processBatchBindings(rows = [], defaultStoreId = null, credentials = {}, options = {}) {
  // Normalize and validate
  const { validRows, errors, summary } = normalizeBindingRows(rows, defaultStoreId);

  if (validRows.length === 0) {
    return {
      validations: { errors },
      results: [],
      summary: {
        ...summary,
        status: 'validation_failed',
        message: 'No valid rows to process'
      }
    };
  }

  // Execute batch bindings
  const results = await executeBatchBindings(validRows, credentials, options);

  // Calculate final summary
  const successCount = results.filter((r) => r.status === 'success').length;
  const failureCount = results.filter((r) => r.status === 'error').length;

  return {
    validations: { errors },
    results,
    summary: {
      ...summary,
      status: successCount > 0 ? 'completed' : 'failed',
      successCount,
      failureCount,
      message: `Binding completed: ${successCount} successful, ${failureCount} failed`
    }
  };
}

module.exports = {
  normalizeBindingRow,
  validateBindingRow,
  normalizeBindingRows,
  executeBatchBindings,
  processBatchBindings,
  BATCH_BIND_ALIASES
};
