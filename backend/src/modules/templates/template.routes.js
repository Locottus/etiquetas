const express = require('express');
const { z } = require('zod');

const { authenticateJwt } = require('../../middlewares/auth.middleware');
const { requireTenantAccess, requireTenantOwnership } = require('../../middlewares/authorization.middleware');
const { getSetting } = require('../providers/provider-setting.service');
const { authenticateZkongProvider } = require('../providers/provider.service');
const { getLabel } = require('../labels/label.service');
const {
  listTemplates,
  listTemplatesFromZkong,
  syncTemplatesFromZkongToLocal,
  getTemplateCategoriesFromZkong,
  getTemplateAttributesFromZkong,
  bindTemplateToLabel,
  listTemplateBindingHistoryByLabel
} = require('./template.service');

const templateRouter = express.Router();

const zkongSyncSchema = z.object({
  empresaId: z.string().uuid(),
  tiendaId: z.string().uuid().nullable().optional(),
  page: z.number().int().min(0).max(200).optional(),
  size: z.number().int().min(1).max(200).optional(),
  sceneNumber: z.number().int().min(1).max(4).optional(),
  hardwareType: z.string().nullable().optional(),
  templateSize: z.string().nullable().optional(),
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

const bindSchema = z.object({
  labelId: z.string().uuid(),
  templateId: z.number().int().positive(),
  templateName: z.string().nullable().optional(),
  storeId: z.string().nullable().optional(),
  priceTagCode: z.string().nullable().optional(),
  shelfNum: z.string().nullable().optional(),
  productCodes: z.array(z.string().min(1)).min(1).max(10).optional(),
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

templateRouter.get('/', authenticateJwt, requireTenantAccess, async (req, res, next) => {
  try {
    const requestedEmpresaId = typeof req.query.empresaId === 'string' ? req.query.empresaId : null;
    const empresaId = requestedEmpresaId || req.tenant || null;
    if (!requireTenantOwnership(req, res, empresaId)) {
      return;
    }
    const tiendaId = typeof req.query.tiendaId === 'string' ? req.query.tiendaId : null;
    const data = await listTemplates(empresaId, tiendaId);
    return res.json({ success: true, data, requestId: req.requestId });
  } catch (error) {
    return next(error);
  }
});

templateRouter.post('/zkong/live', authenticateJwt, requireTenantAccess, async (req, res) => {
  const parsed = zkongSyncSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: parsed.error.message },
      requestId: req.requestId
    });
  }

  if (!requireTenantOwnership(req, res, parsed.data.empresaId)) {
    return;
  }

  try {
    const credentialOverrides = req.user?.es_administrador === true ? parsed.data.credentials || {} : {};
    const credentials = await resolveZkongCredentials(credentialOverrides);
    const data = await listTemplatesFromZkong({
      empresaId: parsed.data.empresaId,
      tiendaId: parsed.data.tiendaId || null,
      page: parsed.data.page,
      size: parsed.data.size,
      sceneNumber: parsed.data.sceneNumber,
      hardwareType: parsed.data.hardwareType,
      templateSize: parsed.data.templateSize,
      credentials,
      authFn: async (innerCredentials) => authenticateZkongProvider(innerCredentials)
    });

    return res.json({ success: true, data, requestId: req.requestId });
  } catch (error) {
    const statusCode = error?.code === 'ZKONG_CREDENTIALS_MISSING' ? 400 : 502;
    return res.status(statusCode).json({
      success: false,
      error: {
        code: error?.code || 'TEMPLATES_ZKONG_LIVE_FAILED',
        message: error?.message || 'Unable to load live templates from ZKONG'
      },
      requestId: req.requestId
    });
  }
});

templateRouter.post('/zkong/sync-local', authenticateJwt, requireTenantAccess, async (req, res) => {
  const parsed = zkongSyncSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: parsed.error.message },
      requestId: req.requestId
    });
  }


  if (!requireTenantOwnership(req, res, parsed.data.empresaId)) {
    return;
  }

  try {
    const credentialOverrides = req.user?.es_administrador === true ? parsed.data.credentials || {} : {};
    const credentials = await resolveZkongCredentials(credentialOverrides);
    const data = await syncTemplatesFromZkongToLocal({
      empresaId: parsed.data.empresaId,
      tiendaId: parsed.data.tiendaId || null,
      page: parsed.data.page,
      size: parsed.data.size,
      sceneNumber: parsed.data.sceneNumber,
      hardwareType: parsed.data.hardwareType,
      templateSize: parsed.data.templateSize,
      credentials,
      authFn: async (innerCredentials) => authenticateZkongProvider(innerCredentials)
    });

    return res.json({ success: true, data, requestId: req.requestId });
  } catch (error) {
    const statusCode = error?.code === 'ZKONG_CREDENTIALS_MISSING' ? 400 : 502;
    return res.status(statusCode).json({
      success: false,
      error: {
        code: error?.code || 'TEMPLATES_ZKONG_SYNC_LOCAL_FAILED',
        message: error?.message || 'Unable to sync local templates from ZKONG'
      },
      requestId: req.requestId
    });
  }
});

templateRouter.get('/zkong/categories', authenticateJwt, async (req, res) => {
  try {
    const credentials = await resolveZkongCredentials({});
    const data = await getTemplateCategoriesFromZkong(credentials, async (innerCredentials) => authenticateZkongProvider(innerCredentials));
    return res.json({ success: true, data, requestId: req.requestId });
  } catch (error) {
    const statusCode = error?.code === 'ZKONG_CREDENTIALS_MISSING' ? 400 : 502;
    return res.status(statusCode).json({
      success: false,
      error: {
        code: error?.code || 'TEMPLATES_ZKONG_CATEGORIES_FAILED',
        message: error?.message || 'Unable to load template categories from ZKONG'
      },
      requestId: req.requestId
    });
  }
});

templateRouter.get('/zkong/attributes', authenticateJwt, async (req, res) => {
  try {
    const credentials = await resolveZkongCredentials({});
    const data = await getTemplateAttributesFromZkong(credentials, async (innerCredentials) => authenticateZkongProvider(innerCredentials));
    return res.json({ success: true, data, requestId: req.requestId });
  } catch (error) {
    const statusCode = error?.code === 'ZKONG_CREDENTIALS_MISSING' ? 400 : 502;
    return res.status(statusCode).json({
      success: false,
      error: {
        code: error?.code || 'TEMPLATES_ZKONG_ATTRIBUTES_FAILED',
        message: error?.message || 'Unable to load template attributes from ZKONG'
      },
      requestId: req.requestId
    });
  }
});

templateRouter.post('/zkong/bind-multi', authenticateJwt, requireTenantAccess, async (req, res) => {
  const parsed = bindSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: parsed.error.message },
      requestId: req.requestId
    });
  }

  try {
    const label = await getLabel(parsed.data.labelId);
    if (!label) {
      return res.status(404).json({
        success: false,
        error: { code: 'RESOURCE_NOT_FOUND', message: 'Label not found' },
        requestId: req.requestId
      });
    }
    if (!requireTenantOwnership(req, res, label.empresaId)) {
      return;
    }

    const isAdministrator = req.user?.es_administrador === true;
    const credentialOverrides = isAdministrator ? parsed.data.credentials || {} : {};
    const credentials = await resolveZkongCredentials(credentialOverrides);
    const data = await bindTemplateToLabel({
      labelId: parsed.data.labelId,
      templateId: parsed.data.templateId,
      templateName: parsed.data.templateName,
      storeId: isAdministrator ? parsed.data.storeId : null,
      priceTagCode: parsed.data.priceTagCode,
      shelfNum: parsed.data.shelfNum,
      productCodes: parsed.data.productCodes,
      createdBy: req.user?.sub || req.user?.usuario || null,
      credentials,
      authFn: async (innerCredentials) => authenticateZkongProvider(innerCredentials)
    });

    return res.json({ success: true, data, requestId: req.requestId });
  } catch (error) {
    const statusCode = error?.code === 'ZKONG_CREDENTIALS_MISSING' ? 400 : 502;
    return res.status(statusCode).json({
      success: false,
      error: {
        code: error?.code || 'TEMPLATES_ZKONG_BIND_MULTI_FAILED',
        message: error?.message || 'Unable to bind template to label in ZKONG'
      },
      requestId: req.requestId
    });
  }
});

templateRouter.get('/bindings', authenticateJwt, requireTenantAccess, async (req, res) => {
  const labelId = typeof req.query.labelId === 'string' ? req.query.labelId : null;
  const limitRaw = typeof req.query.limit === 'string' ? Number(req.query.limit) : null;

  if (!labelId) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'labelId query parameter is required'
      },
      requestId: req.requestId
    });
  }

  try {
    const label = await getLabel(labelId);
    if (!label) {
      return res.status(404).json({
        success: false,
        error: { code: 'RESOURCE_NOT_FOUND', message: 'Label not found' },
        requestId: req.requestId
      });
    }
    if (!requireTenantOwnership(req, res, label.empresaId)) {
      return;
    }

    const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(100, Math.trunc(limitRaw))) : 30;
    const data = await listTemplateBindingHistoryByLabel(labelId, limit);
    return res.json({ success: true, data, requestId: req.requestId });
  } catch (error) {
    return res.status(502).json({
      success: false,
      error: {
        code: error?.code || 'TEMPLATES_BINDING_HISTORY_FAILED',
        message: error?.message || 'Unable to load template binding history'
      },
      requestId: req.requestId
    });
  }
});

module.exports = { templateRouter };
