const { createLabel, updateLabel, getLabelsByCodes } = require('./label.service');
const { importLabelsFromRows } = require('./label-import');
const { syncLabelRecordWithZkong } = require('./label-sync');

function buildPersistPayload(row, existing, fallbackCompanyId) {
  return {
    empresaId: row.empresaId ?? existing.empresaId ?? fallbackCompanyId ?? null,
    tiendaId: row.tiendaId ?? existing.tiendaId ?? null,
    syncStatus: row.syncStatus ?? existing.syncStatus ?? 'pendiente',
    productCode: row.productCode,
    productSku: row.productSku ?? existing.productSku ?? null,
    itemTitle: row.itemTitle ?? existing.itemTitle ?? null,
    promotionText: row.promotionText ?? existing.promotionText ?? null,
    barCode: row.barCode ?? existing.barCode ?? null,
    originalPrice: row.originalPrice ?? existing.originalPrice ?? null,
    price: row.price ?? existing.price ?? null,
    unitName: row.unitName ?? existing.unitName ?? null,
    attrCategory: row.attrCategory ?? existing.attrCategory ?? null,
    attrName: row.attrName ?? existing.attrName ?? null,
    custFeature1: row.custFeature1 ?? existing.custFeature1 ?? null,
    custFeature2: row.custFeature2 ?? existing.custFeature2 ?? null,
    zkongStoreId: row.zkongStoreId ?? existing.zkongStoreId ?? null,
    priceTagBarCode: row.priceTagBarCode ?? existing.priceTagBarCode ?? null,
    zkongTemplateId: row.zkongTemplateId ?? existing.zkongTemplateId ?? null,
    zkongTemplateName: row.zkongTemplateName ?? existing.zkongTemplateName ?? null
  };
}

/**
 * Shared pipeline for the JSON (`/import`) and multipart (`/import-file`) label import routes.
 * `collectRecords: false` keeps memory flat for very large spreadsheets by returning counters only.
 */
async function runLabelImport({
  rows = [],
  companies = [],
  stores = [],
  fallbackCompanyId = null,
  syncToZkong = true,
  credentials = null,
  credentialsErrorMessage = null,
  collectRecords = true,
  onProgress = null
} = {}) {
  const syncSummary = {
    enabled: syncToZkong,
    attempted: 0,
    success: 0,
    failed: 0,
    skipped: 0,
    credentialsError: credentialsErrorMessage || null
  };

  const normalizedRows = await importLabelsFromRows(rows, companies, stores, fallbackCompanyId, async (row) => row);
  const existingLabels = await getLabelsByCodes(normalizedRows.map((row) => row.productCode));
  const existingByCompanyAndCode = new Map(
    existingLabels.map((label) => [`${label.empresaId || 'null'}|${label.productCode}`, label])
  );

  const imported = [];
  const details = [];
  let created = 0;
  let updated = 0;

  const reportProgress = () => {
    if (typeof onProgress !== 'function') {
      return;
    }

    onProgress({
      processed: created + updated,
      imported: created + updated,
      created,
      updated,
      synced: syncSummary.success,
      failed: syncSummary.failed,
      skipped: syncSummary.skipped
      ,details
    });
  };

  for (const row of normalizedRows) {
    const effectiveEmpresaId = row.empresaId ?? fallbackCompanyId ?? null;
    const existingLabel = existingByCompanyAndCode.get(`${effectiveEmpresaId || 'null'}|${row.productCode}`)
      || existingByCompanyAndCode.get(`null|${row.productCode}`)
      || null;

    let savedLabel = null;
    let operation = 'created';

    if (existingLabel) {
      savedLabel = await updateLabel(existingLabel.id, buildPersistPayload(row, existingLabel, fallbackCompanyId));
      updated += 1;
      operation = 'updated';
    } else {
      const createPayload = {
        ...row,
        empresaId: effectiveEmpresaId,
        tiendaId: row.tiendaId ?? null
      };

      try {
        savedLabel = await createLabel(createPayload);
        created += 1;
      } catch (error) {
        const duplicateDetected = typeof error?.message === 'string' && error.message.toLowerCase().includes('duplicate key value');
        if (!duplicateDetected) {
          throw error;
        }

        // Fallback for import idempotency: if unique (empresa_id, product_code) already exists, update it.
        const conflictCandidates = await getLabelsByCodes([row.productCode]);
        const conflictLabel = conflictCandidates.find((label) =>
          label.productCode === row.productCode
          && label.empresaId === (createPayload.empresaId ?? label.empresaId)
        );

        if (!conflictLabel) {
          throw error;
        }

        savedLabel = await updateLabel(conflictLabel.id, buildPersistPayload(row, conflictLabel, createPayload.empresaId));
        updated += 1;
        operation = 'updated';
      }
    }

    if (!savedLabel) {
      continue;
    }

    const pushRecord = (record) => {
      if (collectRecords) {
        imported.push(record);
      }
    };

    if (!syncToZkong) {
      syncSummary.skipped += 1;
      details.push({ productCode: row.productCode, operation, status: 'skipped', code: null, message: 'Sync to ZKONG was disabled.' });
      pushRecord(savedLabel);
      reportProgress();
      continue;
    }

    if (!credentials) {
      syncSummary.failed += 1;
      const failedSync = await updateLabel(savedLabel.id, {
        syncStatus: 'error',
        fechaSincronizacion: null
      });

      pushRecord(failedSync || savedLabel);
      details.push({ productCode: row.productCode, operation, status: 'error', code: 'ZKONG_CREDENTIALS_MISSING', message: credentialsErrorMessage || 'ZKONG credentials are not configured.' });
      reportProgress();
      continue;
    }

    syncSummary.attempted += 1;
    const synced = await syncLabelRecordWithZkong(savedLabel, credentials);
    if (synced.sync.success) {
      syncSummary.success += 1;
    } else {
      syncSummary.failed += 1;
    }

    details.push({
      productCode: row.productCode,
      operation,
      status: synced.sync.success ? 'success' : 'error',
      code: synced.sync.errorCode || null,
      message: synced.sync.message || (synced.sync.success ? 'Synced to ZKONG.' : 'ZKONG sync failed.')
    });

    pushRecord(synced.data);
    reportProgress();
  }

  return {
    imported,
    sync: syncSummary,
    summary: {
      normalizedRows: normalizedRows.length,
      created,
      updated,
      processed: created + updated
    }
  };
}

module.exports = { runLabelImport };
