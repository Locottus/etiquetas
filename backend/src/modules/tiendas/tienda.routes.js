const express = require('express');
const z = require('zod');
const { authenticateJwt } = require('../../middlewares/auth.middleware');
const { requireAdmin } = require('../../middlewares/authorization.middleware');
const { listTiendas, getTienda, createTienda, updateTienda } = require('./tienda.service');

const tiendaRouter = express.Router();

const tiendaCreateSchema = z.object({
  empresaId: z.string().uuid(),
  nombre: z.string().min(1),
  codigo: z.string().nullable().optional(),
  direccion: z.string().nullable().optional(),
  activo: z.boolean().optional()
});

const tiendaPatchSchema = z.object({
  empresaId: z.string().uuid().optional(),
  nombre: z.string().min(1).optional(),
  codigo: z.string().nullable().optional(),
  direccion: z.string().nullable().optional(),
  activo: z.boolean().optional()
});

tiendaRouter.get('/', authenticateJwt, async (req, res, next) => {
  try {
    const empresaId = typeof req.query.empresaId === 'string' ? req.query.empresaId : null;
    return res.json({ success: true, data: await listTiendas(empresaId), requestId: req.requestId });
  } catch (error) { next(error); }
});

tiendaRouter.get('/:id', authenticateJwt, async (req, res, next) => {
  try {
    const data = await getTienda(req.params.id);
    if (!data) {
      return res.status(404).json({ success: false, error: { code: 'STORE_NOT_FOUND', message: 'Store not found' }, requestId: req.requestId });
    }
    return res.json({ success: true, data, requestId: req.requestId });
  } catch (error) { next(error); }
});

tiendaRouter.post('/', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const parsed = tiendaCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.message }, requestId: req.requestId });
    }
    return res.status(201).json({ success: true, data: await createTienda(parsed.data), requestId: req.requestId });
  } catch (error) { next(error); }
});

tiendaRouter.patch('/:id', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const parsed = tiendaPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.message }, requestId: req.requestId });
    }
    const data = await updateTienda(req.params.id, parsed.data);
    if (!data) {
      return res.status(404).json({ success: false, error: { code: 'STORE_NOT_FOUND', message: 'Store not found' }, requestId: req.requestId });
    }
    return res.json({ success: true, data, requestId: req.requestId });
  } catch (error) { next(error); }
});

module.exports = { tiendaRouter };