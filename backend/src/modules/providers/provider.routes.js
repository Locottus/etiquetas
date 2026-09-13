const express = require('express');
const { randomUUID } = require('crypto');
const { z } = require('zod');
const { authenticateJwt } = require('../../middlewares/auth.middleware');
const { requireAdmin, requireTenantAccess, requireTenantOwnership } = require('../../middlewares/authorization.middleware');
const {
  receiveZkongProductImageFile,
  receiveZkongPictureProductFile,
  receiveZkongMerchantAssetFile,
  receiveZkongMerchantVideoFile
} = require('../../middlewares/media-upload.middleware');
const { getUserProfile } = require('../auth/auth.service');
const { getSetting } = require('./provider-setting.service');
const { syncEmpresaFromZkongStore } = require('../empresas/empresa.service');
const { listTiendas } = require('../tiendas/tienda.service');
const { syncTiendaFromZkongStore } = require('../tiendas/tienda.service');
const {
  authenticateZkongProvider,
  buildZkongSyncPayload,
  resolveZkongTenant,
  buildZkongSyncDiagnostics,
  listZkongStores,
  createZkongStore,
  updateZkongStore,
  deactivateZkongStore,
  syncLabelToZkong,
  bindZkongLabel,
  unbindZkongPriceTags,
  uploadZkongPictureProduct,
  uploadZkongOrdinaryProductImage,
  deleteZkongProductImages,
  uploadZkongMerchantMedia,
  uploadZkongMerchantVideo
} = require('./provider.service');
const { getLabelsByIds, getLabel, updateLabel } = require('../labels/label.service');
const { createTemplateBindingHistoryEvent } = require('../templates/template.service');

const providerRouter = express.Router();
const PROVIDER_ROUTE_TIMEOUT_MS = Number(process.env.PROVIDER_ROUTE_TIMEOUT_MS || 80000);
const PROVIDER_SYNC_CONCURRENCY = Number(process.env.PROVIDER_SYNC_CONCURRENCY || 2);
const PROVIDER_SYNC_MAX_QUEUE = Number(process.env.PROVIDER_SYNC_MAX_QUEUE || 200);
const PROVIDER_BULK_SYNC_CONCURRENCY = Number(process.env.PROVIDER_BULK_SYNC_CONCURRENCY || 3);
const PROVIDER_BULK_SYNC_MAX_ITEMS = Number(process.env.PROVIDER_BULK_SYNC_MAX_ITEMS || 500);
const PROVIDER_BULK_JOB_TTL_MS = Number(process.env.PROVIDER_BULK_JOB_TTL_MS || 30 * 60 * 1000);
let activeSyncJobs = 0;
const syncQueue = [];
const bulkSyncJobs = new Map();

const zkongStoreCreateSchema = z.object({
  storeName: z.string().min(1).max(100),
  dataCombination: z.union([z.literal(0), z.literal(1)]).optional(),
  externalStoreId: z.string().max(40).nullable().optional(),
  contacts: z.string().max(40).nullable().optional(),
  phone: z.string().max(40).nullable().optional(),
  mailbox: z.string().max(60).nullable().optional(),
  address: z.string().max(200).nullable().optional(),
  comment: z.string().max(200).nullable().optional()
});

const zkongStoreUpdateSchema = z.object({
  storeName: z.string().min(1).max(100),
  externalStoreId: z.string().max(40).nullable().optional(),
  contacts: z.string().max(40).nullable().optional(),
  phone: z.string().max(40).nullable().optional(),
  mailbox: z.string().max(60).nullable().optional(),
  address: z.string().max(200).nullable().optional(),
  comment: z.string().max(200).nullable().optional()
});

const bindLabelSchema = z.object({
  labelId: z.string().uuid().nullable().optional(),
  storeId: z.string().nullable().optional(),
  productCode: z.string().nullable().optional(),
  barCode: z.string().nullable().optional(),
  itemBarCode: z.string().nullable().optional(),
  priceTagCode: z.string().nullable().optional(),
  shelfNum: z.string().nullable().optional(),
  apMac: z.string().nullable().optional(),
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

const unbindLabelSchema = z.object({
  labelId: z.string().uuid().nullable().optional(),
  storeId: z.string().nullable().optional(),
  priceTagCodes: z.array(z.string().min(1)).min(1).max(50).optional(),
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

function normalizeTimeoutMs(value, fallbackMs) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallbackMs;
  }

  return Math.floor(parsed);
}

function normalizePositiveInteger(value, fallbackValue) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallbackValue;
  }

  return Math.floor(parsed);
}

function mapValidationIssues(issues = []) {
  return issues.map((issue) => ({
    field: issue.path.join('.'),
    message: issue.message
  }));
}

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
    storeId: sanitizeSettingValue(overrides?.storeId) || null
  };

  if (!merged.account || !merged.password) {
    const error = new Error('ZKONG credentials are not configured. Save account/password in Settings first.');
    error.code = 'ZKONG_CREDENTIALS_MISSING';
    throw error;
  }

  return merged;
}

function sanitizeValue(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const text = String(value).trim();
  return text.length > 0 ? text : null;
}

function resolveCompanyStoreZkongId(stores = [], company = null) {
  const companyStoreId = sanitizeValue(company?.zkongStoreId);
  if (companyStoreId && /^\d+$/.test(companyStoreId)) {
    return companyStoreId;
  }

  const activeStore = stores.find((store) => store?.activo && store?.zkongStoreId && /^\d+$/.test(String(store.zkongStoreId)));
  if (activeStore?.zkongStoreId) {
    return String(activeStore.zkongStoreId);
  }

  const anyStore = stores.find((store) => store?.zkongStoreId && /^\d+$/.test(String(store.zkongStoreId)));
  return anyStore?.zkongStoreId ? String(anyStore.zkongStoreId) : null;
}

async function resolveMediaScope(req, payload = {}) {
  const isAdministrator = req.user?.es_administrador === true;
  const profile = req.user?.sub ? await getUserProfile(req.user.sub) : null;
  const company = profile?.empresa || null;
  const stores = company?.id ? await listTiendas(company.id) : [];

  const requestedStoreId = sanitizeValue(payload.storeId);
  const directMerchantId = sanitizeValue(payload.merchantId);
  const companyMerchantId = sanitizeValue(company?.merchantId);
  const merchantId = isAdministrator ? (directMerchantId || companyMerchantId) : companyMerchantId;

  if (!merchantId) {
    const error = new Error('Merchant context is required for this media operation.');
    error.code = 'MEDIA_SCOPE_UNAVAILABLE';
    throw error;
  }

  const resolveStoreCandidate = (candidate, allowDirectNumeric) => {
    const normalizedCandidate = sanitizeValue(candidate);
    if (!normalizedCandidate) {
      return null;
    }

    const storeMatch = stores.find((store) => {
      const storeId = sanitizeValue(store?.id);
      const zkongStoreId = sanitizeValue(store?.zkongStoreId);
      const codigo = sanitizeValue(store?.codigo);
      return storeId === normalizedCandidate || zkongStoreId === normalizedCandidate || codigo === normalizedCandidate;
    });

    if (storeMatch?.zkongStoreId && /^\d+$/.test(String(storeMatch.zkongStoreId))) {
      return String(storeMatch.zkongStoreId);
    }

    if (allowDirectNumeric && /^\d+$/.test(normalizedCandidate)) {
      return normalizedCandidate;
    }

    return null;
  };

  const storeId = resolveStoreCandidate(requestedStoreId, isAdministrator) || resolveCompanyStoreZkongId(stores, company);

  if (requestedStoreId && !storeId) {
    const error = new Error('The requested store does not belong to this user context.');
    error.code = 'MEDIA_STORE_NOT_ALLOWED';
    throw error;
  }

  return {
    companyId: company?.id || null,
    companyName: company?.nombre || null,
    merchantId,
    storeId,
    isAdministrator
  };
}

function buildMediaRequestSummary(file, scope, extra = {}) {
  return {
    fileName: file?.originalname || null,
    mimeType: file?.mimetype || null,
    sizeBytes: file?.size || null,
    companyId: scope.companyId,
    companyName: scope.companyName,
    merchantId: scope.merchantId,
    storeId: scope.storeId,
    ...extra
  };
}

function toMediaErrorResponse(res, error, requestId) {
  const statusCode = error?.code === 'MEDIA_SCOPE_UNAVAILABLE' || error?.code === 'MEDIA_STORE_NOT_ALLOWED'
    ? 403
    : error?.code === 'VALIDATION_ERROR'
      ? 400
      : error?.code === 'MEDIA_FILE_TOO_LARGE'
        ? 413
        : 502;

  return res.status(statusCode).json({
    success: false,
    error: {
      code: error?.code || 'PROVIDER_MEDIA_FAILED',
      message: error?.message || 'Unable to upload media'
    },
    requestId
  });
}

async function syncLocalCompanyAndStore(store, options = {}) {
  const empresa = await syncEmpresaFromZkongStore(store, options);
  if (empresa?.id) {
    await syncTiendaFromZkongStore(empresa.id, store);
  }

  return empresa;
}

function createBulkJob(totalItems, requestedIds = []) {
  const id = randomUUID();
  const createdAt = new Date().toISOString();
  const job = {
    id,
    status: 'queued',
    createdAt,
    startedAt: null,
    finishedAt: null,
    total: totalItems,
    processed: 0,
    successCount: 0,
    failCount: 0,
    requestedIds,
    results: []
  };

  bulkSyncJobs.set(id, job);
  setTimeout(() => {
    bulkSyncJobs.delete(id);
  }, normalizePositiveInteger(process.env.PROVIDER_BULK_JOB_TTL_MS, PROVIDER_BULK_JOB_TTL_MS));

  return job;
}

function updateBulkJobProgress(job, result) {
  job.processed += 1;
  if (result.success) {
    job.successCount += 1;
  } else {
    job.failCount += 1;
  }

  job.results.push(result);
}

async function runBulkSyncJob(job, labels, credentials) {
  job.status = 'running';
  job.startedAt = new Date().toISOString();

  const workerCount = Math.min(
    labels.length,
    normalizePositiveInteger(process.env.PROVIDER_BULK_SYNC_CONCURRENCY, PROVIDER_BULK_SYNC_CONCURRENCY)
  );

  let index = 0;

  const workers = Array.from({ length: workerCount }, () => (async () => {
    while (true) {
      const currentIndex = index;
      index += 1;

      if (currentIndex >= labels.length) {
        break;
      }

      const label = labels[currentIndex];

      try {
        const payload = await withRouteTimeout(
          () => runQueuedSyncTask(() => syncLabelToZkong(label, credentials, null, async (innerCredentials) => authenticateZkongProvider(innerCredentials))),
          `ZKONG sync operation for label ${label.id}`
        );

        updateBulkJobProgress(job, {
          labelId: label.id,
          success: true,
          warnings: payload?.warnings ?? [],
          batchCode: payload?.batchImport?.code ?? null
        });
      } catch (error) {
        updateBulkJobProgress(job, {
          labelId: label.id,
          success: false,
          errorCode: error?.code || 'PROVIDER_SYNC_FAILED',
          message: error?.message || 'Unable to sync label',
          details: error?.details || null
        });
      }
    }
  })());

  await Promise.all(workers);

  job.status = job.failCount > 0 ? 'completed_with_errors' : 'completed';
  job.finishedAt = new Date().toISOString();
}

function runQueuedSyncTask(task) {
  const maxConcurrency = normalizePositiveInteger(process.env.PROVIDER_SYNC_CONCURRENCY, PROVIDER_SYNC_CONCURRENCY);
  const maxQueue = normalizePositiveInteger(process.env.PROVIDER_SYNC_MAX_QUEUE, PROVIDER_SYNC_MAX_QUEUE);

  if (syncQueue.length >= maxQueue) {
    const queueError = new Error(`Provider sync queue is full (${maxQueue}). Try again shortly.`);
    queueError.code = 'PROVIDER_QUEUE_FULL';
    return Promise.reject(queueError);
  }

  return new Promise((resolve, reject) => {
    syncQueue.push({ task, resolve, reject });

    const drainQueue = () => {
      while (activeSyncJobs < maxConcurrency && syncQueue.length > 0) {
        const queuedTask = syncQueue.shift();
        activeSyncJobs += 1;

        Promise.resolve()
          .then(() => queuedTask.task())
          .then((result) => queuedTask.resolve(result))
          .catch((error) => queuedTask.reject(error))
          .finally(() => {
            activeSyncJobs -= 1;
            drainQueue();
          });
      }
    };

    drainQueue();
  });
}

async function withRouteTimeout(task, operationName) {
  const timeoutMs = normalizeTimeoutMs(process.env.PROVIDER_ROUTE_TIMEOUT_MS, PROVIDER_ROUTE_TIMEOUT_MS);
  let timeoutHandle = null;

  const timeoutPromise = new Promise((_, reject) => {
    timeoutHandle = setTimeout(() => {
      const timeoutError = new Error(`${operationName} timed out after ${timeoutMs}ms`);
      timeoutError.code = 'PROVIDER_TIMEOUT';
      reject(timeoutError);
    }, timeoutMs);
  });

  try {
    return await Promise.race([task(), timeoutPromise]);
  } finally {
    if (timeoutHandle) {
      clearTimeout(timeoutHandle);
    }
  }
}

providerRouter.post('/zkong/auth', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const payload = await withRouteTimeout(
      () => authenticateZkongProvider(req.body || {}),
      'ZKONG auth operation'
    );
    const tenant = resolveZkongTenant(payload, req.body || {});

    // Keep auth endpoint resilient: sync payload is optional and should not block login.
    let syncPayload = null;
    let syncPayloadWarning = null;
    const hasLabel = Boolean(req.body?.label && typeof req.body.label === 'object');

    if (hasLabel) {
      try {
        syncPayload = buildZkongSyncPayload(req.body.label, tenant);
      } catch (error) {
        syncPayloadWarning = error?.message || 'Unable to build sync payload';
      }
    }

    return res.json({
      success: true,
      data: {
        ...payload,
        syncPayload,
        syncPayloadWarning
      },
      requestId: req.requestId
    });
  } catch (error) {
    const statusCode = error?.code === 'PROVIDER_TIMEOUT' ? 504 : 502;
    return res.status(statusCode).json({
      success: false,
      error: {
        code: error?.code === 'PROVIDER_TIMEOUT' ? 'PROVIDER_TIMEOUT' : 'PROVIDER_AUTH_FAILED',
        message: error.message || 'Unable to authenticate with ZKONG'
      },
      requestId: req.requestId
    });
  }
});

providerRouter.post('/zkong/sync-label', authenticateJwt, requireTenantAccess, async (req, res, next) => {
  try {
    const labelEmpresaId = req.body?.label?.empresaId || req.body?.label?.empresa_id || null;
    if (!requireTenantOwnership(req, res, labelEmpresaId)) {
      return;
    }

    const storedCredentials = await getStoredProviderCredentials();
    const credentials = {
      ...storedCredentials,
      ...(req.body?.credentials || {})
    };

    const result = await withRouteTimeout(
      () => runQueuedSyncTask(() => syncLabelToZkong(req.body?.label || {}, credentials, null, async (innerCredentials) => authenticateZkongProvider(innerCredentials))),
      'ZKONG sync operation'
    );
    return res.json({ success: true, data: result, requestId: req.requestId });
  } catch (error) {
    const statusCode = error?.code === 'PROVIDER_TIMEOUT' ? 504 : error?.code === 'PROVIDER_QUEUE_FULL' ? 429 : 502;
    return res.status(statusCode).json({
      success: false,
      error: {
        code: error?.code === 'PROVIDER_TIMEOUT' ? 'PROVIDER_TIMEOUT' : error?.code === 'PROVIDER_QUEUE_FULL' ? 'PROVIDER_QUEUE_FULL' : 'PROVIDER_SYNC_FAILED',
        message: error.message || 'Unable to sync label with ZKONG',
        details: error?.details || null
      },
      requestId: req.requestId
    });
  }
});

providerRouter.post('/zkong/bind-label', authenticateJwt, requireTenantAccess, async (req, res, next) => {
  const parsed = bindLabelSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid payload',
        details: mapValidationIssues(parsed.error.issues)
      },
      requestId: req.requestId
    });
  }

  try {
    const label = parsed.data.labelId ? await getLabel(parsed.data.labelId) : null;
    if (parsed.data.labelId && !label) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'LABEL_NOT_FOUND',
          message: 'Label not found'
        },
        requestId: req.requestId
      });
    }

    if (label && label.empresaId !== req.tenant) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'AUTH_FORBIDDEN',
          message: 'Label does not belong to the authenticated company'
        },
        requestId: req.requestId
      });
    }

    const directStoreId = String(parsed.data.storeId || '').trim();
    const directItemBarCode = String(parsed.data.itemBarCode || parsed.data.barCode || parsed.data.productCode || '').trim();
    const directPriceTagCode = String(parsed.data.priceTagCode || '').trim();
    if (!label && (!directStoreId || !directItemBarCode || !directPriceTagCode)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'BIND_FIELDS_REQUIRED',
          message: 'labelId or explicit storeId + productId(itemBarCode) + priceTagCode is required'
        },
        requestId: req.requestId
      });
    }

    const credentials = await resolveZkongCredentials(parsed.data.credentials || {});
    const bindResult = await withRouteTimeout(
      () => runQueuedSyncTask(() => bindZkongLabel(
        credentials,
        label || {},
        {
          storeId: parsed.data.storeId,
          productCode: parsed.data.productCode,
          barCode: parsed.data.barCode,
          itemBarCode: parsed.data.itemBarCode,
          priceTagCode: parsed.data.priceTagCode,
          shelfNum: parsed.data.shelfNum,
          apMac: parsed.data.apMac
        },
        {},
        null,
        async (innerCredentials) => authenticateZkongProvider(innerCredentials)
      )),
      'ZKONG bind label operation'
    );

    if (label) {
      await updateLabel(label.id, {
        syncStatus: 'sincronizado',
        priceTagBarCode: bindResult?.priceTagCode || label.priceTagBarCode || null
      });

      await createTemplateBindingHistoryEvent({
        labelId: label.id,
        empresaId: label.empresaId,
        tiendaId: label.tiendaId,
        zkongStoreId: bindResult?.storeId || label.zkongStoreId || null,
        templateId: label.zkongTemplateId ?? null,
        templateName: label.zkongTemplateName ?? null,
        sceneNumber: null,
        operation: 'bind_label',
        status: 'success',
        priceTagCode: bindResult?.priceTagCode || label.priceTagBarCode || null,
        itemBarCode: bindResult?.itemBarCode || label.barCode || label.productSku || label.productCode || null,
        productCodes: [label.productCode].filter(Boolean),
        providerCode: bindResult?.response?.code ?? null,
        providerMessage: bindResult?.response?.message ?? null,
        providerPayload: bindResult?.response ?? null,
        createdBy: req.user?.sub || req.user?.usuario || null
      });
    }

    return res.json({ success: true, data: bindResult, requestId: req.requestId });
  } catch (error) {
    const statusCode = error?.code === 'PROVIDER_TIMEOUT'
      ? 504
      : error?.code === 'PROVIDER_QUEUE_FULL'
        ? 429
        : error?.code === 'ZKONG_CREDENTIALS_MISSING'
          ? 400
          : 502;

    return res.status(statusCode).json({
      success: false,
      error: {
        code: error?.code === 'PROVIDER_TIMEOUT'
          ? 'PROVIDER_TIMEOUT'
          : error?.code === 'PROVIDER_QUEUE_FULL'
            ? 'PROVIDER_QUEUE_FULL'
            : error?.code === 'ZKONG_CREDENTIALS_MISSING'
              ? 'ZKONG_CREDENTIALS_MISSING'
              : 'PROVIDER_BIND_FAILED',
        message: error.message || 'Unable to bind label with ZKONG',
        details: error?.details || null
      },
      requestId: req.requestId
    });
  }
});

providerRouter.post('/zkong/unbind-label', authenticateJwt, requireTenantAccess, async (req, res, next) => {
  const parsed = unbindLabelSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid payload',
        details: mapValidationIssues(parsed.error.issues)
      },
      requestId: req.requestId
    });
  }

  try {
    const label = parsed.data.labelId ? await getLabel(parsed.data.labelId) : null;
    if (parsed.data.labelId && !label) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'LABEL_NOT_FOUND',
          message: 'Label not found'
        },
        requestId: req.requestId
      });
    }

    if (label && label.empresaId !== req.tenant) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'AUTH_FORBIDDEN',
          message: 'Label does not belong to the authenticated company'
        },
        requestId: req.requestId
      });
    }

    const credentials = await resolveZkongCredentials(parsed.data.credentials || {});
    const priceTagCodes = Array.isArray(parsed.data.priceTagCodes) && parsed.data.priceTagCodes.length > 0
      ? parsed.data.priceTagCodes
      : (label?.priceTagBarCode ? [label.priceTagBarCode] : []);

    if (priceTagCodes.length === 0) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'PRICE_TAG_REQUIRED',
          message: 'At least one priceTagCode is required for unbind'
        },
        requestId: req.requestId
      });
    }

    const unbindResult = await withRouteTimeout(
      () => runQueuedSyncTask(() => unbindZkongPriceTags(
        credentials,
        {
          storeId: parsed.data.storeId || label?.zkongStoreId || credentials.storeId,
          priceTagCodes
        },
        {},
        null,
        async (innerCredentials) => authenticateZkongProvider(innerCredentials)
      )),
      'ZKONG unbind label operation'
    );

    if (label) {
      await updateLabel(label.id, {
        syncStatus: 'desvinculada'
      });

      await createTemplateBindingHistoryEvent({
        labelId: label.id,
        empresaId: label.empresaId,
        tiendaId: label.tiendaId,
        zkongStoreId: unbindResult?.storeId || label.zkongStoreId || null,
        templateId: label.zkongTemplateId ?? null,
        templateName: label.zkongTemplateName ?? null,
        sceneNumber: null,
        operation: 'unbind_label',
        status: 'success',
        priceTagCode: Array.isArray(unbindResult?.priceTagCodes) && unbindResult.priceTagCodes.length > 0
          ? unbindResult.priceTagCodes[0]
          : (label.priceTagBarCode || null),
        itemBarCode: label.productCode || label.productSku || label.barCode || null,
        productCodes: [label.productCode].filter(Boolean),
        providerCode: unbindResult?.response?.code ?? null,
        providerMessage: unbindResult?.response?.message ?? null,
        providerPayload: unbindResult?.response ?? null,
        createdBy: req.user?.sub || req.user?.usuario || null
      });
    }

    return res.json({ success: true, data: unbindResult, requestId: req.requestId });
  } catch (error) {
    const statusCode = error?.code === 'PROVIDER_TIMEOUT'
      ? 504
      : error?.code === 'PROVIDER_QUEUE_FULL'
        ? 429
        : error?.code === 'ZKONG_CREDENTIALS_MISSING'
          ? 400
          : 502;

    return res.status(statusCode).json({
      success: false,
      error: {
        code: error?.code === 'PROVIDER_TIMEOUT'
          ? 'PROVIDER_TIMEOUT'
          : error?.code === 'PROVIDER_QUEUE_FULL'
            ? 'PROVIDER_QUEUE_FULL'
            : error?.code === 'ZKONG_CREDENTIALS_MISSING'
              ? 'ZKONG_CREDENTIALS_MISSING'
              : 'PROVIDER_UNBIND_FAILED',
        message: error.message || 'Unable to unbind label in ZKONG',
        details: error?.details || null
      },
      requestId: req.requestId
    });
  }
});

providerRouter.post('/zkong/media/picture-products', authenticateJwt, receiveZkongPictureProductFile, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: { code: 'MEDIA_FILE_REQUIRED', message: 'Attach a multipartFile image.' },
        requestId: req.requestId
      });
    }

    const scope = await resolveMediaScope(req, {
      merchantId: req.query?.merchantId,
      storeId: req.query?.storeId
    });

    const result = await uploadZkongPictureProduct(
      await resolveZkongCredentials({}),
      {
        merchantId: scope.merchantId,
        barCode: req.query?.barCode || req.query?.barcode,
        modelColor: req.query?.modelColor,
        modelSize: req.query?.modelSize,
        picSize: req.query?.picSize,
        itemTitle: req.query?.itemTitle,
        parseAlgorithm: req.query?.parseAlgorithm,
        storeId: scope.storeId
      },
      req.file,
      null,
      async (innerCredentials) => authenticateZkongProvider(innerCredentials)
    );

    return res.json({ success: true, data: result, requestId: req.requestId });
  } catch (error) {
    return toMediaErrorResponse(res, error, req.requestId);
  }
});

providerRouter.post('/zkong/media/product-images', authenticateJwt, receiveZkongProductImageFile, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: { code: 'MEDIA_FILE_REQUIRED', message: 'Attach a multipartFile image.' },
        requestId: req.requestId
      });
    }

    const scope = await resolveMediaScope(req, {
      merchantId: req.query?.merchantId,
      storeId: req.query?.storeId
    });

    const result = await uploadZkongOrdinaryProductImage(
      await resolveZkongCredentials({}),
      {
        merchantId: scope.merchantId,
        barcode: req.query?.barcode || req.query?.barCode,
        picNum: req.query?.picNum,
        storeId: scope.storeId
      },
      req.file,
      null,
      async (innerCredentials) => authenticateZkongProvider(innerCredentials)
    );

    return res.json({ success: true, data: result, requestId: req.requestId });
  } catch (error) {
    return toMediaErrorResponse(res, error, req.requestId);
  }
});

providerRouter.delete('/zkong/media/product-images', authenticateJwt, async (req, res) => {
  try {
    const scope = await resolveMediaScope(req, {
      merchantId: req.body?.merchantId,
      storeId: req.body?.storeId
    });

    const result = await deleteZkongProductImages(
      await resolveZkongCredentials({}),
      {
        merchantId: scope.merchantId,
        barcode: req.body?.barcode || req.body?.barCode,
        picIndex: req.body?.picIndex,
        storeId: scope.storeId
      },
      null,
      async (innerCredentials) => authenticateZkongProvider(innerCredentials)
    );

    return res.json({ success: true, data: result, requestId: req.requestId });
  } catch (error) {
    return toMediaErrorResponse(res, error, req.requestId);
  }
});

providerRouter.post('/zkong/media/merchant-assets', authenticateJwt, receiveZkongMerchantAssetFile, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: { code: 'MEDIA_FILE_REQUIRED', message: 'Attach a multipartFile asset.' },
        requestId: req.requestId
      });
    }

    const scope = await resolveMediaScope(req, { merchantId: req.query?.merchantId });
    const result = await uploadZkongMerchantMedia(
      await resolveZkongCredentials({}),
      {
        merchantId: scope.merchantId
      },
      req.file,
      null,
      async (innerCredentials) => authenticateZkongProvider(innerCredentials)
    );

    return res.json({ success: true, data: result, requestId: req.requestId });
  } catch (error) {
    return toMediaErrorResponse(res, error, req.requestId);
  }
});

providerRouter.post('/zkong/media/merchant-videos', authenticateJwt, receiveZkongMerchantVideoFile, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: { code: 'MEDIA_FILE_REQUIRED', message: 'Attach a multipartFile video.' },
        requestId: req.requestId
      });
    }

    const scope = await resolveMediaScope(req, { merchantId: req.query?.merchantId });
    const result = await uploadZkongMerchantVideo(
      await resolveZkongCredentials({}),
      {
        merchantId: scope.merchantId
      },
      req.file,
      null,
      async (innerCredentials) => authenticateZkongProvider(innerCredentials)
    );

    return res.json({ success: true, data: result, requestId: req.requestId });
  } catch (error) {
    return toMediaErrorResponse(res, error, req.requestId);
  }
});

providerRouter.post('/zkong/sync-labels-batch', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const requestedIds = Array.isArray(req.body?.labelIds)
      ? req.body.labelIds.filter((value) => typeof value === 'string' && value.length > 0)
      : [];

    if (requestedIds.length === 0) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'labelIds is required and must include at least one label id'
        },
        requestId: req.requestId
      });
    }

    const maxItems = normalizePositiveInteger(process.env.PROVIDER_BULK_SYNC_MAX_ITEMS, PROVIDER_BULK_SYNC_MAX_ITEMS);
    if (requestedIds.length > maxItems) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'BULK_LIMIT_EXCEEDED',
          message: `Maximum labels per bulk request is ${maxItems}`
        },
        requestId: req.requestId
      });
    }

    const labels = await getLabelsByIds(requestedIds);
    if (labels.length === 0) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'LABELS_NOT_FOUND',
          message: 'No labels found for provided ids'
        },
        requestId: req.requestId
      });
    }

    const job = createBulkJob(labels.length, requestedIds);
    const credentials = req.body?.credentials || {};

    runBulkSyncJob(job, labels, credentials).catch((error) => {
      job.status = 'failed';
      job.finishedAt = new Date().toISOString();
      updateBulkJobProgress(job, {
        labelId: null,
        success: false,
        errorCode: error?.code || 'PROVIDER_BULK_FAILED',
        message: error?.message || 'Bulk sync process failed'
      });
    });

    return res.status(202).json({
      success: true,
      data: {
        jobId: job.id,
        status: job.status,
        total: job.total,
        createdAt: job.createdAt
      },
      requestId: req.requestId
    });
  } catch (error) {
    return res.status(502).json({
      success: false,
      error: {
        code: 'PROVIDER_BULK_START_FAILED',
        message: error.message || 'Unable to start bulk sync process'
      },
      requestId: req.requestId
    });
  }
});

providerRouter.get('/zkong/sync-labels-batch/:jobId', authenticateJwt, requireAdmin, async (req, res, next) => {
  const job = bulkSyncJobs.get(req.params.jobId);
  if (!job) {
    return res.status(404).json({
      success: false,
      error: {
        code: 'BULK_JOB_NOT_FOUND',
        message: 'Bulk sync job not found or expired'
      },
      requestId: req.requestId
    });
  }

  return res.json({
    success: true,
    data: {
      id: job.id,
      status: job.status,
      createdAt: job.createdAt,
      startedAt: job.startedAt,
      finishedAt: job.finishedAt,
      total: job.total,
      processed: job.processed,
      successCount: job.successCount,
      failCount: job.failCount,
      results: job.results
    },
    requestId: req.requestId
  });
});

providerRouter.post('/zkong/diagnostics', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const credentials = await resolveZkongCredentials(req.body?.credentials || {});
    const diagnostics = await withRouteTimeout(
      () => buildZkongSyncDiagnostics(req.body?.label || {}, credentials, async (innerCredentials) => authenticateZkongProvider(innerCredentials)),
      'ZKONG diagnostics operation'
    );
    return res.json({ success: true, data: diagnostics, requestId: req.requestId });
  } catch (error) {
    const statusCode = error?.code === 'PROVIDER_TIMEOUT' ? 504 : error?.code === 'ZKONG_CREDENTIALS_MISSING' ? 400 : 502;
    return res.status(statusCode).json({
      success: false,
      error: {
        code: error?.code === 'PROVIDER_TIMEOUT'
          ? 'PROVIDER_TIMEOUT'
          : error?.code === 'ZKONG_CREDENTIALS_MISSING'
            ? 'ZKONG_CREDENTIALS_MISSING'
            : 'PROVIDER_DIAGNOSTICS_FAILED',
        message: error.message || 'Unable to build ZKONG diagnostics'
      },
      requestId: req.requestId
    });
  }
});

providerRouter.post('/zkong/stores', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const credentials = await resolveZkongCredentials(req.body?.credentials || {});
    const stores = await withRouteTimeout(
      () => listZkongStores(credentials, null, async (innerCredentials) => authenticateZkongProvider(innerCredentials)),
      'ZKONG stores operation'
    );

    await Promise.all(
      stores.map((store) => syncLocalCompanyAndStore(store, { dataCombination: req.body?.dataCombination }))
    );

    return res.json({ success: true, data: stores, requestId: req.requestId });
  } catch (error) {
    const statusCode = error?.code === 'PROVIDER_TIMEOUT' ? 504 : error?.code === 'ZKONG_CREDENTIALS_MISSING' ? 400 : 502;
    return res.status(statusCode).json({
      success: false,
      error: {
        code: error?.code === 'PROVIDER_TIMEOUT'
          ? 'PROVIDER_TIMEOUT'
          : error?.code === 'ZKONG_CREDENTIALS_MISSING'
            ? 'ZKONG_CREDENTIALS_MISSING'
            : 'PROVIDER_STORES_FAILED',
        message: error.message || 'Unable to query ZKONG stores'
      },
      requestId: req.requestId
    });
  }
});

providerRouter.get('/zkong/stores/list', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const credentials = await resolveZkongCredentials({});
    const stores = await withRouteTimeout(
      () => listZkongStores(credentials, null, async (innerCredentials) => authenticateZkongProvider(innerCredentials)),
      'ZKONG stores list operation'
    );

    return res.json({ success: true, data: stores, requestId: req.requestId });
  } catch (error) {
    const statusCode = error?.code === 'PROVIDER_TIMEOUT' ? 504 : error?.code === 'ZKONG_CREDENTIALS_MISSING' ? 400 : 502;
    return res.status(statusCode).json({
      success: false,
      error: {
        code: error?.code === 'PROVIDER_TIMEOUT'
          ? 'PROVIDER_TIMEOUT'
          : error?.code === 'ZKONG_CREDENTIALS_MISSING'
            ? 'ZKONG_CREDENTIALS_MISSING'
            : 'PROVIDER_STORES_FAILED',
        message: error.message || 'Unable to query ZKONG stores'
      },
      requestId: req.requestId
    });
  }
});

providerRouter.post('/zkong/stores/sync-local', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const credentials = await resolveZkongCredentials({});
    const stores = await withRouteTimeout(
      () => listZkongStores(credentials, null, async (innerCredentials) => authenticateZkongProvider(innerCredentials)),
      'ZKONG stores local sync operation'
    );

    for (const store of stores) {
      await syncLocalCompanyAndStore(store);
    }

    return res.json({
      success: true,
      data: {
        storesProcessed: stores.length,
        storesSynchronized: stores.length
      },
      requestId: req.requestId
    });
  } catch (error) {
    const statusCode = error?.code === 'PROVIDER_TIMEOUT' ? 504 : error?.code === 'ZKONG_CREDENTIALS_MISSING' ? 400 : 502;
    return res.status(statusCode).json({
      success: false,
      error: {
        code: error?.code === 'PROVIDER_TIMEOUT'
          ? 'PROVIDER_TIMEOUT'
          : error?.code === 'ZKONG_CREDENTIALS_MISSING'
            ? 'ZKONG_CREDENTIALS_MISSING'
            : 'PROVIDER_STORES_LOCAL_SYNC_FAILED',
        message: error.message || 'Unable to synchronize ZKONG stores locally'
      },
      requestId: req.requestId
    });
  }
});

providerRouter.post('/zkong/stores/create', authenticateJwt, requireAdmin, async (req, res, next) => {
  const parsed = zkongStoreCreateSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid payload',
        details: mapValidationIssues(parsed.error.issues)
      },
      requestId: req.requestId
    });
  }

  try {
    const credentials = await resolveZkongCredentials({});
    const store = await withRouteTimeout(
      () => createZkongStore(credentials, parsed.data, null, async (innerCredentials) => authenticateZkongProvider(innerCredentials)),
      'ZKONG create store operation'
    );

    await syncLocalCompanyAndStore(store, { dataCombination: parsed.data.dataCombination });

    return res.status(201).json({ success: true, data: store, requestId: req.requestId });
  } catch (error) {
    const statusCode = error?.code === 'PROVIDER_TIMEOUT' ? 504 : error?.code === 'ZKONG_CREDENTIALS_MISSING' ? 400 : 502;
    return res.status(statusCode).json({
      success: false,
      error: {
        code: error?.code === 'PROVIDER_TIMEOUT'
          ? 'PROVIDER_TIMEOUT'
          : error?.code === 'ZKONG_CREDENTIALS_MISSING'
            ? 'ZKONG_CREDENTIALS_MISSING'
            : 'PROVIDER_STORE_CREATE_FAILED',
        message: error.message || 'Unable to create ZKONG store',
        details: error?.details || null
      },
      requestId: req.requestId
    });
  }
});

providerRouter.put('/zkong/stores/:id', authenticateJwt, requireAdmin, async (req, res, next) => {
  const parsed = zkongStoreUpdateSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid payload',
        details: mapValidationIssues(parsed.error.issues)
      },
      requestId: req.requestId
    });
  }

  try {
    const credentials = await resolveZkongCredentials({});
    const store = await withRouteTimeout(
      () => updateZkongStore(credentials, req.params.id, parsed.data, null, async (innerCredentials) => authenticateZkongProvider(innerCredentials)),
      'ZKONG update store operation'
    );

    await syncLocalCompanyAndStore(store);

    return res.json({ success: true, data: store, requestId: req.requestId });
  } catch (error) {
    const notFound = /not found/i.test(String(error?.message || ''));
    const statusCode = notFound ? 404 : error?.code === 'PROVIDER_TIMEOUT' ? 504 : error?.code === 'ZKONG_CREDENTIALS_MISSING' ? 400 : 502;
    return res.status(statusCode).json({
      success: false,
      error: {
        code: notFound
          ? 'STORE_NOT_FOUND'
          : error?.code === 'PROVIDER_TIMEOUT'
            ? 'PROVIDER_TIMEOUT'
            : error?.code === 'ZKONG_CREDENTIALS_MISSING'
              ? 'ZKONG_CREDENTIALS_MISSING'
              : 'PROVIDER_STORE_UPDATE_FAILED',
        message: error.message || 'Unable to update ZKONG store',
        details: error?.details || null
      },
      requestId: req.requestId
    });
  }
});

providerRouter.delete('/zkong/stores/:id', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const credentials = await resolveZkongCredentials({});
    const store = await withRouteTimeout(
      () => deactivateZkongStore(credentials, req.params.id, null, async (innerCredentials) => authenticateZkongProvider(innerCredentials)),
      'ZKONG deactivate store operation'
    );

    await syncLocalCompanyAndStore(store);

    return res.json({ success: true, data: store, requestId: req.requestId });
  } catch (error) {
    const notFound = /not found/i.test(String(error?.message || ''));
    const statusCode = notFound ? 404 : error?.code === 'PROVIDER_TIMEOUT' ? 504 : error?.code === 'ZKONG_CREDENTIALS_MISSING' ? 400 : 502;
    return res.status(statusCode).json({
      success: false,
      error: {
        code: notFound
          ? 'STORE_NOT_FOUND'
          : error?.code === 'PROVIDER_TIMEOUT'
            ? 'PROVIDER_TIMEOUT'
            : error?.code === 'ZKONG_CREDENTIALS_MISSING'
              ? 'ZKONG_CREDENTIALS_MISSING'
              : 'PROVIDER_STORE_DELETE_FAILED',
        message: error.message || 'Unable to deactivate ZKONG store',
        details: error?.details || null
      },
      requestId: req.requestId
    });
  }
});

module.exports = { providerRouter };