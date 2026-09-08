const express = require('express');
const { z } = require('zod');

const { authenticateJwt } = require('../../middlewares/auth.middleware');
const { requireAdmin, requireTenantAccess } = require('../../middlewares/authorization.middleware');
const {
  listCustomizationsForScope,
  getCatalog,
  rebuildCatalogFromFrontends,
  upsertCustomization,
  deleteCustomization,
  cloneCustomizations,
  normalizePortal,
  normalizeIdioma,
  normalizeModulo,
  getAllowedPortalModules,
  validateUiTextCustomizationInput
} = require('./ui-text-customizations.service');

const uiTextCustomizationRouter = express.Router();

const uiTextCustomizationSchema = z.object({
  empresaId: z.string().uuid(),
  portal: z.enum(['customer', 'administrator']),
  idioma: z.enum(['en', 'es', 'fr', 'pt']),
  modulo: z.enum(['labels', 'products', 'stores', 'dashboard', 'files']),
  clave: z.string().min(1).max(120),
  texto: z.string().min(1).max(500)
});

function validationError(res, req, issues) {
  return res.status(400).json({
    success: false,
    error: {
      code: 'VALIDATION_ERROR',
      message: 'Invalid payload',
      details: issues.map((issue) => ({ field: issue.path.join('.') || 'payload', message: issue.message }))
    },
    requestId: req.requestId
  });
}

uiTextCustomizationRouter.get('/', authenticateJwt, requireTenantAccess, async (req, res, next) => {
  try {
    const empresaId = typeof req.query.empresaId === 'string' ? req.query.empresaId : null;
    const portal = typeof req.query.portal === 'string' ? req.query.portal : 'customer';
    const idioma = typeof req.query.idioma === 'string' ? req.query.idioma : 'es';
    const modulo = typeof req.query.modulo === 'string' ? req.query.modulo : 'products';

    if (!empresaId || !z.string().uuid().safeParse(empresaId).success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'empresaId must be a valid UUID' }, requestId: req.requestId });
    }

    if (req.user?.es_administrador !== true && empresaId !== req.user?.empresa_id && empresaId !== req.user?.empresaId) {
      return res.status(403).json({ success: false, error: { code: 'AUTH_FORBIDDEN', message: 'Company access is not allowed' }, requestId: req.requestId });
    }

    if (req.user?.es_administrador !== true && (portal || 'customer') !== 'customer') {
      return res.status(403).json({ success: false, error: { code: 'AUTH_FORBIDDEN', message: 'Customer portal access is required' }, requestId: req.requestId });
    }

    const normalizedPortal = normalizePortal(portal) || 'customer';
    const normalizedIdioma = normalizeIdioma(idioma) || 'es';
    const normalizedModulo = normalizeModulo(modulo) || 'products';

    const data = await listCustomizationsForScope({
      empresaId,
      portal: normalizedPortal,
      idioma: normalizedIdioma,
      modulo: normalizedModulo
    });

    return res.json({ success: true, data, requestId: req.requestId });
  } catch (error) {
    return next(error);
  }
});

uiTextCustomizationRouter.get('/catalog', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const empresaId = typeof req.query.empresaId === 'string' ? req.query.empresaId : null;
    const portal = typeof req.query.portal === 'string' ? req.query.portal : 'customer';
    const modulo = typeof req.query.modulo === 'string' ? req.query.modulo : 'products';
    const idioma = typeof req.query.idioma === 'string' ? req.query.idioma : 'es';

    if (!empresaId || !z.string().uuid().safeParse(empresaId).success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'empresaId must be a valid UUID' }, requestId: req.requestId });
    }

    const data = await getCatalog({ empresaId, portal, modulo, idioma });
    return res.json({ success: true, data, requestId: req.requestId });
  } catch (error) {
    return next(error);
  }
});

uiTextCustomizationRouter.post('/catalog/rebuild', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const data = await rebuildCatalogFromFrontends();
    return res.status(200).json({ success: true, data, requestId: req.requestId });
  } catch (error) {
    return next(error);
  }
});

uiTextCustomizationRouter.put('/', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const parsed = uiTextCustomizationSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return validationError(res, req, parsed.error.issues);
    }

    const validation = validateUiTextCustomizationInput({
      empresaId: parsed.data.empresaId,
      portal: parsed.data.portal,
      idioma: parsed.data.idioma,
      modulo: parsed.data.modulo,
      clave: parsed.data.clave,
      texto: parsed.data.texto,
      baseText: ''
    });

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid UI customization payload',
          details: validation.errors
        },
        requestId: req.requestId
      });
    }

    const data = await upsertCustomization({
      empresaId: parsed.data.empresaId,
      portal: parsed.data.portal,
      idioma: parsed.data.idioma,
      modulo: parsed.data.modulo,
      clave: parsed.data.clave,
      texto: parsed.data.texto
    });

    return res.status(201).json({ success: true, data, requestId: req.requestId });
  } catch (error) {
    return next(error);
  }
});

uiTextCustomizationRouter.delete('/:id', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    if (!z.string().uuid().safeParse(req.params.id).success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid id' }, requestId: req.requestId });
    }

    const data = await deleteCustomization(req.params.id);
    return res.json({ success: true, data, requestId: req.requestId });
  } catch (error) {
    return next(error);
  }
});

uiTextCustomizationRouter.post('/clone', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const parsed = z.object({
      empresaOrigenId: z.string().uuid(),
      empresaDestinoId: z.string().uuid(),
      portal: z.enum(['customer', 'administrator'])
    }).safeParse(req.body || {});

    if (!parsed.success) {
      return validationError(res, req, parsed.error.issues);
    }

    if (parsed.data.empresaOrigenId === parsed.data.empresaDestinoId) {
      return res.status(409).json({
        success: false,
        error: { code: 'CUSTOMIZATIONS_ALREADY_EXIST', message: 'Source and destination company must be different' },
        requestId: req.requestId
      });
    }

    const data = await cloneCustomizations(parsed.data);
    return res.status(200).json({ success: true, data, requestId: req.requestId });
  } catch (error) {
    return next(error);
  }
});

module.exports = { uiTextCustomizationRouter };
