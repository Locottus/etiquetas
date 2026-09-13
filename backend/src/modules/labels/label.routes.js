const express = require('express');
const z = require('zod');
const { authenticateJwt } = require('../../middlewares/auth.middleware');
const { requireTenantAccess, requireTenantOwnership } = require('../../middlewares/authorization.middleware');
const {
  receiveSpreadsheetFile,
  parseBooleanFlag,
  SPREADSHEET_MAX_ROWS,
  SPREADSHEET_PREVIEW_ROWS
} = require('../../middlewares/spreadsheet-upload.middleware');
const { SPREADSHEET_IMPORT_ERROR_CODES } = require('../../shared/spreadsheet');
const { createImportJob, getImportJob, serializeImportJob, startImportJob } = require('../../shared/import-jobs');
const { getSetting } = require('../providers/provider-setting.service');
const { authenticateZkongProvider, unbindZkongPriceTags } = require('../providers/provider.service');
const { listLabels, getLabel, createLabel, updateLabel, deleteLabel, listLabelsFromZkong, syncLabelsFromZkongToLocal } = require('./label.service');
const { normalizeImportedLabelRows, parseSpreadsheetToRows } = require('./label-import');
const { runLabelImport } = require('./label-import.runner');
const { syncLabelRecordWithZkong } = require('./label-sync');
const { processBatchBindings } = require('./label-batch-bind');
const { getEmpresa } = require('../empresas/empresa.service');
const { listTiendas } = require('../tiendas/tienda.service');

const labelRouter = express.Router();

const labelSchema = z.object({
  empresaId: z.string().uuid().nullable().optional(),
  tiendaId: z.string().uuid().nullable().optional(),
  articuloId: z.string().uuid().nullable().optional(),
  syncStatus: z.enum(['pendiente', 'sincronizado', 'error', 'desvinculada']).nullable().optional(),
  productCode: z.string().nullable().optional(),
  productSku: z.string().nullable().optional(),
  itemTitle: z.string().nullable().optional(),
  promotionText: z.string().nullable().optional(),
  barCode: z.string().nullable().optional(),
  originalPrice: z.string().nullable().optional(),
  price: z.string().nullable().optional(),
  unitName: z.union([z.number(), z.string()]).nullable().optional(),
  attrCategory: z.string().nullable().optional(),
  attrName: z.string().nullable().optional(),
  custFeature1: z.string().nullable().optional(),
  custFeature2: z.string().nullable().optional(),
  zkongStoreId: z.string().nullable().optional(),
  priceTagBarCode: z.string().nullable().optional(),
  zkongTemplateId: z.number().int().positive().nullable().optional(),
  zkongTemplateName: z.string().nullable().optional()
});

const labelCreateSchema = labelSchema.extend({
  empresaId: z.string().uuid(),
  tiendaId: z.string().uuid(),
  productCode: z.string().min(1)
});

const zkongSyncSchema = z.object({
  empresaId: z.string().uuid(),
  tiendaId: z.string().uuid().nullable().optional(),
  credentials: z.object({
    account: z.string().optional(),
    password: z.string().optional(),
    baseUrl: z.string().optional(),
    language: z.string().optional(),
    storeId: z.string().optional(),
    agencyId: z.string().optional(),
    merchantId: z.string().optional()
  }).partial().optional(),
  size: z.number().int().min(1).max(500).optional(),
  maxPages: z.number().int().min(1).max(100).optional()
});

function sanitizeSettingValue(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const text = String(value).trim();
  return text.length > 0 ? text : null;
}

async function getStoredProviderCredentials() {
  const [account, password, baseUrl, language, storeId] = await Promise.all([
    getSetting('zkong.account'),
    getSetting('zkong.password'),
    getSetting('zkong.baseUrl'),
    getSetting('zkong.language'),
    getSetting('zkong.storeId')
  ]);

  return {
    account: sanitizeSettingValue(account?.value),
    password: sanitizeSettingValue(password?.value),
    baseUrl: sanitizeSettingValue(baseUrl?.value),
    language: sanitizeSettingValue(language?.value),
    storeId: sanitizeSettingValue(storeId?.value)
  };
}

async function resolveZkongCredentials(overrides = {}) {
  const stored = await getStoredProviderCredentials();
  const merged = {
    account: sanitizeSettingValue(overrides?.account) || stored.account || null,
    password: sanitizeSettingValue(overrides?.password) || stored.password || null,
    baseUrl: sanitizeSettingValue(overrides?.baseUrl) || stored.baseUrl || null,
    language: sanitizeSettingValue(overrides?.language) || stored.language || null,
    agencyId: sanitizeSettingValue(overrides?.agencyId) || null,
    merchantId: sanitizeSettingValue(overrides?.merchantId) || null,
    storeId: sanitizeSettingValue(overrides?.storeId) || stored.storeId || null
  };

  if (!merged.account || !merged.password) {
    const error = new Error('ZKONG credentials are not configured. Save account/password in Settings first.');
    error.code = 'ZKONG_CREDENTIALS_MISSING';
    throw error;
  }

  return merged;
}

async function resolveImportContext(empresaId) {
  const empresa = await getEmpresa(empresaId);
  if (!empresa) {
    const error = new Error('Company not found for this import.');
    error.code = 'EMPRESA_NOT_FOUND';
    throw error;
  }

  const stores = await listTiendas(empresaId);

  return {
    companies: [{ id: empresa.id, nombre: empresa.nombre }],
    stores: stores.map((store) => ({
      id: store.id,
      empresaId: store.empresaId,
      nombre: store.nombre,
      codigo: store.codigo
    }))
  };
}

labelRouter.get('/', authenticateJwt, requireTenantAccess, async (req, res, next) => {
  try {
    const empresaId = typeof req.query.empresaId === 'string' ? req.query.empresaId : null;
    if (!requireTenantOwnership(req, res, empresaId)) {
      return;
    }
    return res.json({ success: true, data: await listLabels(empresaId), requestId: req.requestId });
  } catch (error) {
    next(error);
  }
});

labelRouter.get('/zkong/live', authenticateJwt, requireTenantAccess, async (req, res) => {
  try {
    const empresaId = typeof req.query.empresaId === 'string' ? req.query.empresaId : null;
    const tiendaId = typeof req.query.tiendaId === 'string' ? req.query.tiendaId : null;
    const size = req.query.size !== undefined ? Number(req.query.size) : undefined;
    const maxPages = req.query.maxPages !== undefined ? Number(req.query.maxPages) : undefined;

    if (!empresaId) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'empresaId is required' },
        requestId: req.requestId
      });
    }

    if (!requireTenantOwnership(req, res, empresaId)) {
      return;
    }

    const credentials = await resolveZkongCredentials({});
    const data = await listLabelsFromZkong({
      empresaId,
      tiendaId,
      credentials,
      size,
      maxPages,
      authFn: async (innerCredentials) => authenticateZkongProvider(innerCredentials)
    });

    return res.json({ success: true, data, requestId: req.requestId });
  } catch (error) {
    const statusCode = error?.code === 'ZKONG_CREDENTIALS_MISSING' ? 400 : 502;
    return res.status(statusCode).json({
      success: false,
      error: {
        code: error?.code || 'LABELS_ZKONG_LIVE_FAILED',
        message: error?.message || 'Unable to load live labels from ZKONG'
      },
      requestId: req.requestId
    });
  }
});

labelRouter.post('/zkong/sync-local', authenticateJwt, requireTenantAccess, async (req, res) => {
  const parsed = zkongSyncSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: parsed.error.message },
      requestId: req.requestId
    });
  }

  try {
    if (!requireTenantOwnership(req, res, parsed.data.empresaId)) {
      return;
    }

    const credentials = await resolveZkongCredentials(parsed.data.credentials || {});
    const result = await syncLabelsFromZkongToLocal({
      empresaId: parsed.data.empresaId,
      tiendaId: parsed.data.tiendaId || null,
      credentials,
      size: parsed.data.size,
      maxPages: parsed.data.maxPages,
      authFn: async (innerCredentials) => authenticateZkongProvider(innerCredentials)
    });

    return res.json({ success: true, data: result, requestId: req.requestId });
  } catch (error) {
    const statusCode = error?.code === 'ZKONG_CREDENTIALS_MISSING' ? 400 : 502;
    return res.status(statusCode).json({
      success: false,
      error: {
        code: error?.code || 'LABELS_ZKONG_SYNC_LOCAL_FAILED',
        message: error?.message || 'Unable to sync local labels from ZKONG'
      },
      requestId: req.requestId
    });
  }
});

labelRouter.get('/:id', authenticateJwt, requireTenantAccess, async (req, res, next) => {
  try {
    const data = await getLabel(req.params.id);
    if (!data) {
      return res.status(404).json({ success: false, error: { code: 'LABEL_NOT_FOUND', message: 'Label not found' }, requestId: req.requestId });
    }
    if (!requireTenantOwnership(req, res, data.empresaId)) {
      return;
    }
    return res.json({ success: true, data, requestId: req.requestId });
  } catch (error) {
    next(error);
  }
});

labelRouter.post('/', authenticateJwt, requireTenantAccess, async (req, res, next) => {
  try {
    const parsed = labelCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.message }, requestId: req.requestId });
    }
    if (!requireTenantOwnership(req, res, parsed.data.empresaId)) {
      return;
    }

    const created = await createLabel(parsed.data);

    try {
      const credentials = await resolveZkongCredentials({});
      const synced = await syncLabelRecordWithZkong(created, credentials);
      return res.status(201).json({ success: true, data: synced.data, sync: synced.sync, requestId: req.requestId });
    } catch (credentialsError) {
      const failedSync = await updateLabel(created.id, {
        syncStatus: 'error',
        fechaSincronizacion: null
      });

      return res.status(201).json({
        success: true,
        data: failedSync || created,
        sync: {
          attempted: false,
          success: false,
          message: credentialsError?.message || 'Local label was created but ZKONG credentials are missing.',
          errorCode: credentialsError?.code || 'ZKONG_CREDENTIALS_MISSING'
        },
        requestId: req.requestId
      });
    }
  } catch (error) {
    return res.status(400).json({
      success: false,
      error: { code: 'LABEL_CREATE_FAILED', message: error.message || 'Unable to create label' },
      requestId: req.requestId
    });
  }
});

labelRouter.post('/import', authenticateJwt, requireTenantAccess, async (req, res, next) => {
  try {
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
    const companies = Array.isArray(req.body?.companies) ? req.body.companies : [];
    const stores = Array.isArray(req.body?.stores) ? req.body.stores : [];
    const fallbackCompanyId = typeof req.body?.fallbackCompanyId === 'string' ? req.body.fallbackCompanyId : null;
    if (!requireTenantOwnership(req, res, fallbackCompanyId)) {
      return;
    }
    const shouldSyncToZkong = req.body?.syncToZkong !== false;

    let credentials = null;
    let credentialsError = null;
    if (shouldSyncToZkong) {
      try {
        credentials = await resolveZkongCredentials(req.body?.credentials || {});
      } catch (error) {
        credentialsError = error;
      }
    }

    const result = await runLabelImport({
      rows,
      companies,
      stores,
      fallbackCompanyId,
      syncToZkong: shouldSyncToZkong,
      credentials,
      credentialsErrorMessage: credentialsError?.message || null
    });

    return res.status(201).json({ success: true, data: result.imported, sync: result.sync, requestId: req.requestId });
  } catch (error) {
    return res.status(400).json({
      success: false,
      error: { code: 'LABEL_IMPORT_FAILED', message: error.message || 'Unable to import labels' },
      requestId: req.requestId
    });
  }
});

/**
 * Multipart import: the spreadsheet is parsed server-side so the browser never has to
 * serialize thousands of rows into a JSON body.
 * `dryRun=true` validates the file and returns a preview without touching the database.
 */
labelRouter.post('/import-file', authenticateJwt, requireTenantAccess, receiveSpreadsheetFile, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: { code: 'IMPORT_FILE_REQUIRED', message: 'Attach a .xlsx, .xls or .csv file in the "file" field.' },
        requestId: req.requestId
      });
    }

    const empresaId = typeof req.body?.empresaId === 'string' ? req.body.empresaId.trim() : '';
    if (!z.string().uuid().safeParse(empresaId).success) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'empresaId is required and must be a UUID.' },
        requestId: req.requestId
      });
    }
    if (!requireTenantOwnership(req, res, empresaId)) {
      return;
    }

    const dryRun = parseBooleanFlag(req.body?.dryRun, false);
    const shouldSyncToZkong = parseBooleanFlag(req.body?.syncToZkong, true);

    const { rows, headers, sheetName } = parseSpreadsheetToRows(req.file.buffer, { maxRows: SPREADSHEET_MAX_ROWS });
    const { companies, stores } = await resolveImportContext(empresaId);

    if (dryRun) {
      const normalized = normalizeImportedLabelRows(rows, companies, stores, empresaId);

      return res.json({
        success: true,
        data: {
          dryRun: true,
          fileName: req.file.originalname,
          sheetName,
          headers,
          totalRows: rows.length,
          validRows: normalized.length,
          invalidRows: rows.length - normalized.length,
          preview: normalized.slice(0, SPREADSHEET_PREVIEW_ROWS)
        },
        requestId: req.requestId
      });
    }

    let credentials = null;
    let credentialsError = null;
    if (shouldSyncToZkong) {
      try {
        credentials = await resolveZkongCredentials({});
      } catch (error) {
        credentialsError = error;
      }
    }

    if (parseBooleanFlag(req.body?.async, false)) {
      const job = createImportJob({
        module: 'labels',
        empresaId,
        fileName: req.file.originalname,
        totalRows: rows.length,
        syncToZkong: shouldSyncToZkong
      });

      job.credentialsError = credentialsError?.message || null;

      startImportJob(job, async (reportProgress) => {
        const result = await runLabelImport({
          rows,
          companies,
          stores,
          fallbackCompanyId: empresaId,
          syncToZkong: shouldSyncToZkong,
          credentials,
          credentialsErrorMessage: credentialsError?.message || null,
          collectRecords: false,
          onProgress: reportProgress
        });

        return {
          processed: result.summary.processed,
          imported: result.summary.processed,
          created: result.summary.created,
          updated: result.summary.updated,
          synced: result.sync.success,
          failed: result.sync.failed,
          skipped: rows.length - result.summary.normalizedRows,
          credentialsError: result.sync.credentialsError
        };
      });

      return res.status(202).json({
        success: true,
        data: serializeImportJob(job),
        requestId: req.requestId
      });
    }

    const result = await runLabelImport({
      rows,
      companies,
      stores,
      fallbackCompanyId: empresaId,
      syncToZkong: shouldSyncToZkong,
      credentials,
      credentialsErrorMessage: credentialsError?.message || null,
      collectRecords: false
    });

    return res.status(201).json({
      success: true,
      data: {
        dryRun: false,
        fileName: req.file.originalname,
        totalRows: rows.length,
        validRows: result.summary.normalizedRows,
        invalidRows: rows.length - result.summary.normalizedRows,
        created: result.summary.created,
        updated: result.summary.updated,
        processed: result.summary.processed
      },
      sync: result.sync,
      requestId: req.requestId
    });
  } catch (error) {
    if (error?.code === 'IMPORT_JOB_LIMIT_REACHED') {
      return res.status(429).json({
        success: false,
        error: { code: error.code, message: error.message },
        requestId: req.requestId
      });
    }

    return res.status(400).json({
      success: false,
      error: {
        code: SPREADSHEET_IMPORT_ERROR_CODES.has(error?.code) ? error.code : 'LABEL_IMPORT_FAILED',
        message: error?.message || 'Unable to import labels'
      },
      requestId: req.requestId
    });
  }
});

labelRouter.get('/import-jobs/:jobId', authenticateJwt, requireTenantAccess, (req, res) => {
  const job = getImportJob(req.params.jobId);

  if (!job || job.module !== 'labels') {
    return res.status(404).json({
      success: false,
      error: { code: 'IMPORT_JOB_NOT_FOUND', message: 'Import job not found or expired.' },
      requestId: req.requestId
    });
  }
  if (!requireTenantOwnership(req, res, job.empresaId)) {
    return;
  }

  return res.json({ success: true, data: serializeImportJob(job), requestId: req.requestId });
});

labelRouter.patch('/:id', authenticateJwt, requireTenantAccess, async (req, res, next) => {
  try {
    const parsed = labelSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.message }, requestId: req.requestId });
    }

    const existing = await getLabel(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, error: { code: 'LABEL_NOT_FOUND', message: 'Label not found' }, requestId: req.requestId });
    }
    if (!requireTenantOwnership(req, res, existing.empresaId)) {
      return;
    }
    if (parsed.data.empresaId && !requireTenantOwnership(req, res, parsed.data.empresaId)) {
      return;
    }

    const updated = await updateLabel(req.params.id, parsed.data);
    if (!updated) {
      return res.status(404).json({ success: false, error: { code: 'LABEL_NOT_FOUND', message: 'Label not found' }, requestId: req.requestId });
    }

    try {
      const credentials = await resolveZkongCredentials({});
      const synced = await syncLabelRecordWithZkong(updated, credentials);
      return res.json({ success: true, data: synced.data, sync: synced.sync, requestId: req.requestId });
    } catch (credentialsError) {
      const failedSync = await updateLabel(updated.id, {
        syncStatus: 'error',
        fechaSincronizacion: null
      });

      return res.json({
        success: true,
        data: failedSync || updated,
        sync: {
          attempted: false,
          success: false,
          message: credentialsError?.message || 'Local label was updated but ZKONG credentials are missing.',
          errorCode: credentialsError?.code || 'ZKONG_CREDENTIALS_MISSING'
        },
        requestId: req.requestId
      });
    }
  } catch (error) {
    next(error);
  }
});

labelRouter.delete('/:id', authenticateJwt, requireTenantAccess, async (req, res, next) => {
  try {
    const existing = await getLabel(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, error: { code: 'LABEL_NOT_FOUND', message: 'Label not found' }, requestId: req.requestId });
    }
    if (!requireTenantOwnership(req, res, existing.empresaId)) {
      return;
    }

    const priceTagCode = existing.priceTagBarCode || null;
    if (!priceTagCode) {
      return res.status(400).json({
        success: false,
        error: { code: 'LABEL_DELETE_FAILED', message: 'priceTagBarCode is required to unbind the label in ZKONG' },
        requestId: req.requestId
      });
    }

    try {
      const credentials = await resolveZkongCredentials({});
      await unbindZkongPriceTags(
        credentials,
        {
          labelId: existing.id,
          storeId: existing.zkongStoreId || credentials.storeId || null,
          priceTagCodes: [priceTagCode]
        },
        {},
        null,
        async (innerCredentials) => authenticateZkongProvider(innerCredentials)
      );
    } catch (syncError) {
      return res.status(502).json({
        success: false,
        error: {
          code: syncError?.code || 'LABEL_ZKONG_DELETE_FAILED',
          message: syncError?.message || 'Unable to delete label in ZKONG'
        },
        requestId: req.requestId
      });
    }

    const deleted = await deleteLabel(req.params.id);
    if (!deleted) {
      return res.status(404).json({ success: false, error: { code: 'LABEL_NOT_FOUND', message: 'Label not found' }, requestId: req.requestId });
    }
    return res.json({ success: true, requestId: req.requestId });
  } catch (error) {
    next(error);
  }
});

/**
 * Batch binding endpoint
 * POST /api/v1/labels/batch-bind
 * Process multiple binding operations from Excel/CSV import
 */
labelRouter.post('/batch-bind', authenticateJwt, requireTenantAccess, async (req, res, next) => {
  try {
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
    const defaultStoreId = typeof req.body?.defaultStoreId === 'string' ? req.body.defaultStoreId : null;
    const empresaId = req.user?.empresaId || (typeof req.body?.empresaId === 'string' ? req.body.empresaId : null);

    if (!rows || rows.length === 0) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'No binding rows provided' },
        requestId: req.requestId
      });
    }

    const credentials = await resolveZkongCredentials({});

    const result = await processBatchBindings(
      rows,
      defaultStoreId,
      credentials,
      {
        empresaId,
        authFn: async (innerCredentials) => authenticateZkongProvider(innerCredentials)
      }
    );

    return res.json({ success: true, data: result, requestId: req.requestId });
  } catch (error) {
    const statusCode = error?.code === 'ZKONG_CREDENTIALS_MISSING' ? 400 : 502;
    return res.status(statusCode).json({
      success: false,
      error: {
        code: error?.code || 'BATCH_BIND_FAILED',
        message: error?.message || 'Unable to process batch binding'
      },
      requestId: req.requestId
    });
  }
});

module.exports = { labelRouter };
