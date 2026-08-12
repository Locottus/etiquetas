const express = require('express');
const z = require('zod');
const { authenticateJwt } = require('../../middlewares/auth.middleware');
const { requireAdmin } = require('../../middlewares/authorization.middleware');
const { listLabels, getLabel, createLabel, updateLabel } = require('./label.service');
const { importLabelsFromRows } = require('./label-import');

const labelRouter = express.Router();

const labelSchema = z.object({
  empresaId: z.string().uuid().nullable().optional(),
  tiendaId: z.string().uuid().nullable().optional(),
  codigo: z.string().min(1).optional(),
  codigoZkong: z.string().nullable().optional(),
  nombre: z.string().nullable().optional(),
  descripcion: z.string().nullable().optional(),
  precio: z.string().nullable().optional(),
  estado: z.enum(['pendiente', 'sincronizado', 'error', 'desvinculada']).optional(),
  itemBarcode: z.string().nullable().optional(),
  storeId: z.string().nullable().optional(),
  metadata: z.record(z.any()).optional()
});

labelRouter.get('/', authenticateJwt, async (req, res, next) => {
  try {
    const empresaId = typeof req.query.empresaId === 'string' ? req.query.empresaId : null;
    return res.json({ success: true, data: await listLabels(empresaId), requestId: req.requestId });
  } catch (error) {
    next(error);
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
    const parsed = labelSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.message }, requestId: req.requestId });
    }
    return res.status(201).json({ success: true, data: await createLabel(parsed.data), requestId: req.requestId });
  } catch (error) {
    next(error);
  }
});

labelRouter.post('/import', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
    const companies = Array.isArray(req.body?.companies) ? req.body.companies : [];
    const fallbackCompanyId = typeof req.body?.fallbackCompanyId === 'string' ? req.body.fallbackCompanyId : null;

    const imported = await importLabelsFromRows(rows, companies, fallbackCompanyId, async (row) => createLabel({
      ...row,
      empresaId: row.empresaId ?? fallbackCompanyId ?? null,
      tiendaId: row.tiendaId ?? null,
      storeId: row.storeId ?? null
    }));

    return res.status(201).json({ success: true, data: imported, requestId: req.requestId });
  } catch (error) {
    next(error);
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

module.exports = { labelRouter };
