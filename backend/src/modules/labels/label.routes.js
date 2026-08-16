const express = require('express');
const z = require('zod');
const { authenticateJwt } = require('../../middlewares/auth.middleware');
const { requireAdmin } = require('../../middlewares/authorization.middleware');
const { listLabels, getLabel, createLabel, updateLabel, deleteLabel, getLabelsByCodes } = require('./label.service');
const { importLabelsFromRows } = require('./label-import');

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
  priceTagBarCode: z.string().nullable().optional()
});

const labelCreateSchema = labelSchema.extend({
  empresaId: z.string().uuid(),
  tiendaId: z.string().uuid(),
  productCode: z.string().min(1)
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
    const existingByCode = new Map(existingLabels.map((label) => [label.productCode, label]));
    const imported = [];

    for (const row of normalizedRows) {
      const existingLabel = existingByCode.get(row.productCode);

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
          priceTagBarCode: row.priceTagBarCode ?? existingLabel.priceTagBarCode ?? null
        }));
      } else {
        imported.push(await createLabel({
          ...row,
          empresaId: row.empresaId ?? fallbackCompanyId ?? null,
          tiendaId: row.tiendaId ?? null
        }));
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

module.exports = { labelRouter };
