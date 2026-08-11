const express = require('express');
const z = require('zod');
const { authenticateJwt } = require('../../middlewares/auth.middleware');
const { requireAdmin } = require('../../middlewares/authorization.middleware');
const { listDepartamentos, getDepartamento, createDepartamento, updateDepartamento } = require('./departamento.service');

const departamentoRouter = express.Router();

const departamentoSchema = z.object({
  empresaId: z.string().uuid().nullable().optional(),
  nombre: z.string().min(1),
  codigo: z.string().nullable().optional(),
  activo: z.boolean().optional()
});

departamentoRouter.get('/', authenticateJwt, async (req, res, next) => {
  try {
    return res.json({ success: true, data: await listDepartamentos(), requestId: req.requestId });
  } catch (error) { next(error); }
});

departamentoRouter.get('/:id', authenticateJwt, async (req, res, next) => {
  try {
    const data = await getDepartamento(req.params.id);
    if (!data) {
      return res.status(404).json({ success: false, error: { code: 'DEPARTMENT_NOT_FOUND', message: 'Department not found' }, requestId: req.requestId });
    }
    return res.json({ success: true, data, requestId: req.requestId });
  } catch (error) { next(error); }
});

departamentoRouter.post('/', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const parsed = departamentoSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.message }, requestId: req.requestId });
    }
    return res.status(201).json({ success: true, data: await createDepartamento(parsed.data), requestId: req.requestId });
  } catch (error) { next(error); }
});

departamentoRouter.patch('/:id', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const parsed = departamentoSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.message }, requestId: req.requestId });
    }
    const data = await updateDepartamento(req.params.id, parsed.data);
    if (!data) {
      return res.status(404).json({ success: false, error: { code: 'DEPARTMENT_NOT_FOUND', message: 'Department not found' }, requestId: req.requestId });
    }
    return res.json({ success: true, data, requestId: req.requestId });
  } catch (error) { next(error); }
});

module.exports = { departamentoRouter };