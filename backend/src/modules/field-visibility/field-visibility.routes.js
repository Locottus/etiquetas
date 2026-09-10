const express = require('express');
const { z } = require('zod');

const { authenticateJwt } = require('../../middlewares/auth.middleware');
const { requireAdmin, requireTenantAccess } = require('../../middlewares/authorization.middleware');
const { getFieldVisibilityCatalog, setFieldVisibility } = require('./field-visibility.service');

const router = express.Router();

const componentSchema = z.enum(['products', 'labels', 'dashboard', 'stores', 'users', 'settings', 'audit', 'files', 'handheld']);

router.get('/', authenticateJwt, requireTenantAccess, async (req, res, next) => {
  try {
    const empresaId = typeof req.query.empresaId === 'string' ? req.query.empresaId : null;
    const componente = typeof req.query.componente === 'string' ? req.query.componente : 'products';

    if (!empresaId || !z.string().uuid().safeParse(empresaId).success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'empresaId must be a valid UUID' } });
    }

    const parsed = componentSchema.safeParse(componente);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid componente' } });
    }

    const data = await getFieldVisibilityCatalog({ empresaId, componente: parsed.data });
    return res.json({ success: true, data });
  } catch (error) {
    return next(error);
  }
});

router.put('/', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const parsed = z.object({
      empresaId: z.string().uuid(),
      componente: componentSchema,
      campo: z.string().min(1).max(120),
      visible: z.boolean()
    }).safeParse(req.body || {});

    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid payload' } });
    }

    const data = await setFieldVisibility(parsed.data);
    return res.status(201).json({ success: true, data });
  } catch (error) {
    return next(error);
  }
});

module.exports = { fieldVisibilityRouter: router };
