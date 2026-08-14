const express = require('express');
const { z } = require('zod');

const { authenticateJwt } = require('../../middlewares/auth.middleware');
const { requireAdmin } = require('../../middlewares/authorization.middleware');
const { listEmpresas, getEmpresa, createEmpresa, updateEmpresa } = require('./empresa.service');

const empresaRouter = express.Router();

const empresaSchema = z.object({
  nombre: z.string().min(2),
  direccion: z.string().min(2),
  telefono: z.string().min(5),
  paginaWeb: z.string().max(100).nullable().optional(),
  activo: z.boolean().optional(),
  fechaInicio: z.string().datetime({ offset: true }).nullable().optional(),
  fechaExpiracion: z.string().datetime({ offset: true }).nullable().optional()
});

function validationError(res, req, issues) {
  return res.status(400).json({
    success: false,
    error: {
      code: 'VALIDATION_ERROR',
      message: 'Invalid payload',
      details: issues.map((i) => ({ field: i.path.join('.'), message: i.message }))
    },
    requestId: req.requestId
  });
}

empresaRouter.get('/', authenticateJwt, async (req, res, next) => {
  try {
    return res.json({ success: true, data: await listEmpresas(), requestId: req.requestId });
  } catch (err) { return next(err); }
});

empresaRouter.get('/:id', authenticateJwt, async (req, res, next) => {
  try {
    const data = await getEmpresa(req.params.id);
    if (!data) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Company not found' }, requestId: req.requestId });
    }
    return res.json({ success: true, data, requestId: req.requestId });
  } catch (err) { return next(err); }
});

empresaRouter.post('/', authenticateJwt, requireAdmin, async (req, res, next) => {
  const parsed = empresaSchema.safeParse(req.body);
  if (!parsed.success) return validationError(res, req, parsed.error.issues);
  try {
    return res.status(201).json({ success: true, data: await createEmpresa(parsed.data), requestId: req.requestId });
  } catch (err) { return next(err); }
});

empresaRouter.patch('/:id', authenticateJwt, requireAdmin, async (req, res, next) => {
  const parsed = empresaSchema.partial().refine((d) => Object.keys(d).length > 0, { message: 'At least one field required' }).safeParse(req.body);
  if (!parsed.success) return validationError(res, req, parsed.error.issues);
  try {
    return res.json({ success: true, data: await updateEmpresa(req.params.id, parsed.data), requestId: req.requestId });
  } catch (err) {
    const code = err.message === 'Company not found' ? 404 : 400;
    return res.status(code).json({
      success: false,
      error: { code: code === 404 ? 'NOT_FOUND' : 'UPDATE_FAILED', message: err.message },
      requestId: req.requestId
    });
  }
});

module.exports = { empresaRouter };
