const express = require('express');
const z = require('zod');
const { authenticateJwt } = require('../../middlewares/auth.middleware');
const { requireAdmin } = require('../../middlewares/authorization.middleware');
const { getSetting } = require('../providers/provider-setting.service');
const { authenticateZkongProvider } = require('../providers/provider.service');
const { listLabels, getLabel, createLabel, updateLabel, deleteLabel, getLabelsByCodes, listLabelsFromZkong, syncLabelsFromZkongToLocal } = require('./label.service');
const { importLabelsFromRows } = require('./label-import');
const { processBatchBindings } = require('./label-batch-bind');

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
  const [account, password, baseUrl, language] = await Promise.all([
    getSetting('zkong.account'),
    getSetting('zkong.password'),
    getSetting('zkong.baseUrl'),
    getSetting('zkong.language')
  ]);

  return {
    account: sanitizeSettingValue(account?.value),
    password: sanitizeSettingValue(password?.value),
    baseUrl: sanitizeSettingValue(baseUrl?.value),
    language: sanitizeSettingValue(language?.value)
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
    storeId: sanitizeSettingValue(overrides?.storeId) || null
  };

  if (!merged.account || !merged.password) {
    const error = new Error('ZKONG credentials are not configured. Save account/password in Settings first.');
    error.code = 'ZKONG_CREDENTIALS_MISSING';
    throw error;
  }

  return merged;
}

labelRouter.get('/', authenticateJwt, async (req, res, next) => {
  try {
    const empresaId = typeof req.query.empresaId === 'string' ? req.query.empresaId : null;
    return res.json({ success: true, data: await listLabels(empresaId), requestId: req.requestId });
  } catch (error) {
    next(error);
  }
});

labelRouter.get('/zkong/live', authenticateJwt, async (req, res) => {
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

labelRouter.post('/zkong/sync-local', authenticateJwt, requireAdmin, async (req, res) => {
  const parsed = zkongSyncSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: parsed.error.message },
      requestId: req.requestId
    });
  }

  try {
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

labelRouter.get('/:id', authenticateJwt, async (req, res, next) => {
  try {
    const data = await getLabel(req.params.id);
    if (!data) {
      return res.status(404).json({ success: false, error: { code: 'LABEL_NOT_FOUND', message: 'Label not found' }, requestId: req.requestId });
    }
    return res.json({ success: true, data, requestId: req.requestId });
  } catch (error) {
    next(error);
  }
});

labelRouter.post('/', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const parsed = labelCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.message }, requestId: req.requestId });
    }
    return res.status(201).json({ success: true, data: await createLabel(parsed.data), requestId: req.requestId });
  } catch (error) {
    return res.status(400).json({
      success: false,
      error: { code: 'LABEL_CREATE_FAILED', message: error.message || 'Unable to create label' },
      requestId: req.requestId
    });
  }
});

labelRouter.post('/import', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
    const companies = Array.isArray(req.body?.companies) ? req.body.companies : [];
    const stores = Array.isArray(req.body?.stores) ? req.body.stores : [];
    const fallbackCompanyId = typeof req.body?.fallbackCompanyId === 'string' ? req.body.fallbackCompanyId : null;

    const normalizedRows = await importLabelsFromRows(rows, companies, stores, fallbackCompanyId, async (row) => row);
    const existingLabels = await getLabelsByCodes(normalizedRows.map((row) => row.productCode));
    const existingByCompanyAndCode = new Map(
      existingLabels.map((label) => [`${label.empresaId || 'null'}|${label.productCode}`, label])
    );
    const imported = [];

    for (const row of normalizedRows) {
      const effectiveEmpresaId = row.empresaId ?? fallbackCompanyId ?? null;
      const existingLabel = existingByCompanyAndCode.get(`${effectiveEmpresaId || 'null'}|${row.productCode}`)
        || existingByCompanyAndCode.get(`null|${row.productCode}`)
        || null;

      if (existingLabel) {
        imported.push(await updateLabel(existingLabel.id, {
          empresaId: row.empresaId ?? existingLabel.empresaId ?? fallbackCompanyId ?? null,
          tiendaId: row.tiendaId ?? existingLabel.tiendaId ?? null,
          syncStatus: row.syncStatus ?? existingLabel.syncStatus ?? 'pendiente',
          productCode: row.productCode,
          productSku: row.productSku ?? existingLabel.productSku ?? null,
          itemTitle: row.itemTitle ?? existingLabel.itemTitle ?? null,
          promotionText: row.promotionText ?? existingLabel.promotionText ?? null,
          barCode: row.barCode ?? existingLabel.barCode ?? null,
          originalPrice: row.originalPrice ?? existingLabel.originalPrice ?? null,
          price: row.price ?? existingLabel.price ?? null,
          unitName: row.unitName ?? existingLabel.unitName ?? null,
          attrCategory: row.attrCategory ?? existingLabel.attrCategory ?? null,
          attrName: row.attrName ?? existingLabel.attrName ?? null,
          custFeature1: row.custFeature1 ?? existingLabel.custFeature1 ?? null,
          custFeature2: row.custFeature2 ?? existingLabel.custFeature2 ?? null,
          zkongStoreId: row.zkongStoreId ?? existingLabel.zkongStoreId ?? null,
          priceTagBarCode: row.priceTagBarCode ?? existingLabel.priceTagBarCode ?? null,
          zkongTemplateId: row.zkongTemplateId ?? existingLabel.zkongTemplateId ?? null,
          zkongTemplateName: row.zkongTemplateName ?? existingLabel.zkongTemplateName ?? null
        }));
      } else {
        const createPayload = {
          ...row,
          empresaId: effectiveEmpresaId,
          tiendaId: row.tiendaId ?? null
        };

        try {
          imported.push(await createLabel(createPayload));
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

          imported.push(await updateLabel(conflictLabel.id, {
            empresaId: createPayload.empresaId ?? conflictLabel.empresaId ?? null,
            tiendaId: createPayload.tiendaId ?? conflictLabel.tiendaId ?? null,
            syncStatus: row.syncStatus ?? conflictLabel.syncStatus ?? 'pendiente',
            productCode: row.productCode,
            productSku: row.productSku ?? conflictLabel.productSku ?? null,
            itemTitle: row.itemTitle ?? conflictLabel.itemTitle ?? null,
            promotionText: row.promotionText ?? conflictLabel.promotionText ?? null,
            barCode: row.barCode ?? conflictLabel.barCode ?? null,
            originalPrice: row.originalPrice ?? conflictLabel.originalPrice ?? null,
            price: row.price ?? conflictLabel.price ?? null,
            unitName: row.unitName ?? conflictLabel.unitName ?? null,
            attrCategory: row.attrCategory ?? conflictLabel.attrCategory ?? null,
            attrName: row.attrName ?? conflictLabel.attrName ?? null,
            custFeature1: row.custFeature1 ?? conflictLabel.custFeature1 ?? null,
            custFeature2: row.custFeature2 ?? conflictLabel.custFeature2 ?? null,
            zkongStoreId: row.zkongStoreId ?? conflictLabel.zkongStoreId ?? null,
            priceTagBarCode: row.priceTagBarCode ?? conflictLabel.priceTagBarCode ?? null,
            zkongTemplateId: row.zkongTemplateId ?? conflictLabel.zkongTemplateId ?? null,
            zkongTemplateName: row.zkongTemplateName ?? conflictLabel.zkongTemplateName ?? null
          }));
        }
      }
    }

    return res.status(201).json({ success: true, data: imported, requestId: req.requestId });
  } catch (error) {
    return res.status(400).json({
      success: false,
      error: { code: 'LABEL_IMPORT_FAILED', message: error.message || 'Unable to import labels' },
      requestId: req.requestId
    });
  }
});

labelRouter.patch('/:id', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const parsed = labelSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.message }, requestId: req.requestId });
    }
    const data = await updateLabel(req.params.id, parsed.data);
    if (!data) {
      return res.status(404).json({ success: false, error: { code: 'LABEL_NOT_FOUND', message: 'Label not found' }, requestId: req.requestId });
    }
    return res.json({ success: true, data, requestId: req.requestId });
  } catch (error) {
    next(error);
  }
});

labelRouter.delete('/:id', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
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
labelRouter.post('/batch-bind', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
    const defaultStoreId = typeof req.body?.defaultStoreId === 'string' ? req.body.defaultStoreId : null;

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
