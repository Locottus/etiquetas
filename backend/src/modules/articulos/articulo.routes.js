const express = require('express');
const { z } = require('zod');

const { authenticateJwt } = require('../../middlewares/auth.middleware');
const { requireAdmin } = require('../../middlewares/authorization.middleware');
const { getSetting } = require('../providers/provider-setting.service');
const { authenticateZkongProvider, syncLabelToZkong } = require('../providers/provider.service');
const {
  listArticulos,
  getArticulo,
  createArticulo,
  updateArticulo,
  deactivateArticulo,
  listArticulosFromZkong,
  syncArticulosFromZkongToLocal,
  importArticulosFromRows
} = require('./articulo.service');

const articuloRouter = express.Router();

const articuloSchema = z.object({
  empresaId: z.string().uuid(),
  productCode: z.string().min(1),
  productSku: z.string().nullable().optional(),
  itemTitle: z.string().nullable().optional(),
  promotionText: z.string().nullable().optional(),
  barCode: z.string().nullable().optional(),
  originalPrice: z.union([z.string(), z.number()]).nullable().optional(),
  price: z.union([z.string(), z.number()]).nullable().optional(),
  unitName: z.union([z.string(), z.number()]).nullable().optional(),
  attrCategory: z.string().nullable().optional(),
  attrName: z.string().nullable().optional(),
  custFeature1: z.string().nullable().optional(),
  custFeature2: z.string().nullable().optional(),
  syncStatus: z.enum(['pendiente', 'sincronizado', 'error', 'desvinculada']).nullable().optional(),
  zkongStoreId: z.string().nullable().optional(),
  priceTagBarCode: z.string().nullable().optional(),
  zkongTemplateId: z.number().int().positive().nullable().optional(),
  zkongTemplateName: z.string().nullable().optional(),
  source: z.string().nullable().optional(),
  fechaSincronizacion: z.string().datetime({ offset: true }).nullable().optional(),
  activo: z.boolean().optional()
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

const importSchema = z.object({
  empresaId: z.string().uuid(),
  rows: z.array(z.record(z.any())).min(1),
  syncToZkong: z.boolean().optional(),
  credentials: z.object({
    account: z.string().optional(),
    password: z.string().optional(),
    baseUrl: z.string().optional(),
    language: z.string().optional(),
    storeId: z.string().optional(),
    agencyId: z.string().optional(),
    merchantId: z.string().optional()
  }).partial().optional()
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

articuloRouter.get('/', authenticateJwt, async (req, res, next) => {
  try {
    const empresaId = typeof req.query.empresaId === 'string' ? req.query.empresaId : null;
    const data = await listArticulos(empresaId);
    return res.json({ success: true, data, requestId: req.requestId });
  } catch (error) {
    return next(error);
  }
});

articuloRouter.get('/zkong/live', authenticateJwt, async (req, res) => {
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
    const data = await listArticulosFromZkong({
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
        code: error?.code || 'ARTICLES_ZKONG_LIVE_FAILED',
        message: error?.message || 'Unable to load live items from ZKONG'
      },
      requestId: req.requestId
    });
  }
});

articuloRouter.post('/zkong/sync-local', authenticateJwt, requireAdmin, async (req, res) => {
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
    const result = await syncArticulosFromZkongToLocal({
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
        code: error?.code || 'ARTICLES_ZKONG_SYNC_LOCAL_FAILED',
        message: error?.message || 'Unable to sync local items from ZKONG'
      },
      requestId: req.requestId
    });
  }
});

articuloRouter.post('/import', authenticateJwt, requireAdmin, async (req, res) => {
  const parsed = importSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: parsed.error.message },
      requestId: req.requestId
    });
  }

  try {
    const shouldSync = parsed.data.syncToZkong !== false;
    const credentials = shouldSync
      ? await resolveZkongCredentials(parsed.data.credentials || {})
      : {};

    const result = await importArticulosFromRows({
      empresaId: parsed.data.empresaId,
      rows: parsed.data.rows,
      syncToZkong: shouldSync,
      credentials,
      syncFn: async (item, innerCredentials, fetcher, innerAuthFn) => syncLabelToZkong(item, innerCredentials, fetcher, innerAuthFn),
      authFn: async (innerCredentials) => authenticateZkongProvider(innerCredentials)
    });

    return res.status(201).json({ success: true, data: result, requestId: req.requestId });
  } catch (error) {
    const statusCode = error?.code === 'ZKONG_CREDENTIALS_MISSING' ? 400 : 502;
    return res.status(statusCode).json({
      success: false,
      error: {
        code: error?.code || 'ARTICLE_IMPORT_FAILED',
        message: error?.message || 'Unable to import items'
      },
      requestId: req.requestId
    });
  }
});

articuloRouter.get('/:id', authenticateJwt, async (req, res, next) => {
  try {
    const data = await getArticulo(req.params.id);
    if (!data) {
      return res.status(404).json({
        success: false,
        error: { code: 'ARTICLE_NOT_FOUND', message: 'Article not found' },
        requestId: req.requestId
      });
    }

    return res.json({ success: true, data, requestId: req.requestId });
  } catch (error) {
    return next(error);
  }
});

articuloRouter.post('/', authenticateJwt, requireAdmin, async (req, res, next) => {
  const parsed = articuloSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: parsed.error.message },
      requestId: req.requestId
    });
  }

  try {
    const created = await createArticulo(parsed.data);

    let data = created;
    let sync = {
      attempted: false,
      success: false,
      message: null,
      errorCode: null
    };

    try {
      const credentials = await resolveZkongCredentials({});
      sync.attempted = true;

      await syncLabelToZkong(
        created,
        credentials,
        null,
        async (innerCredentials) => authenticateZkongProvider(innerCredentials)
      );

      const synced = await updateArticulo(created.id, {
        syncStatus: 'sincronizado',
        fechaSincronizacion: new Date().toISOString()
      });

      data = synced || created;
      sync.success = true;
      sync.message = 'Item synced to ZKONG after local creation.';
    } catch (syncError) {
      sync.attempted = true;
      sync.success = false;
      sync.errorCode = syncError?.code || 'ARTICLE_SYNC_FAILED';
      sync.message = syncError?.message || 'Local item was created but sync to ZKONG failed.';

      const failedSync = await updateArticulo(created.id, {
        syncStatus: 'error',
        fechaSincronizacion: null
      });

      data = failedSync || created;
    }

    return res.status(201).json({ success: true, data, sync, requestId: req.requestId });
  } catch (error) {
    return res.status(400).json({
      success: false,
      error: { code: 'ARTICLE_CREATE_FAILED', message: error.message },
      requestId: req.requestId
    });
  }
});

articuloRouter.patch('/:id', authenticateJwt, requireAdmin, async (req, res, next) => {
  const parsed = articuloSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: parsed.error.message },
      requestId: req.requestId
    });
  }

  try {
    const updated = await updateArticulo(req.params.id, parsed.data);
    if (!updated) {
      return res.status(404).json({
        success: false,
        error: { code: 'ARTICLE_NOT_FOUND', message: 'Article not found' },
        requestId: req.requestId
      });
    }

    let data = updated;
    let sync = {
      attempted: false,
      success: false,
      message: null,
      errorCode: null
    };

    try {
      const credentials = await resolveZkongCredentials({});
      sync.attempted = true;

      await syncLabelToZkong(
        updated,
        credentials,
        null,
        async (innerCredentials) => authenticateZkongProvider(innerCredentials)
      );

      const synced = await updateArticulo(updated.id, {
        syncStatus: 'sincronizado',
        fechaSincronizacion: new Date().toISOString()
      });

      data = synced || updated;
      sync.success = true;
      sync.message = 'Item synced to ZKONG after local update.';
    } catch (syncError) {
      sync.attempted = true;
      sync.success = false;
      sync.errorCode = syncError?.code || 'ARTICLE_SYNC_FAILED';
      sync.message = syncError?.message || 'Local item was updated but sync to ZKONG failed.';

      const failedSync = await updateArticulo(updated.id, {
        syncStatus: 'error',
        fechaSincronizacion: null
      });

      data = failedSync || updated;
    }

    return res.json({ success: true, data, sync, requestId: req.requestId });
  } catch (error) {
    return res.status(400).json({
      success: false,
      error: { code: 'ARTICLE_UPDATE_FAILED', message: error.message },
      requestId: req.requestId
    });
  }
});

articuloRouter.delete('/:id', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const deleted = await deactivateArticulo(req.params.id);
    if (!deleted) {
      return res.status(404).json({
        success: false,
        error: { code: 'ARTICLE_NOT_FOUND', message: 'Article not found' },
        requestId: req.requestId
      });
    }

    return res.json({ success: true, requestId: req.requestId });
  } catch (error) {
    return next(error);
  }
});

module.exports = { articuloRouter };
