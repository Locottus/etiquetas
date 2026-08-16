const express = require('express');
const { z } = require('zod');

const { authenticateJwt } = require('../../middlewares/auth.middleware');
const { requireAdmin } = require('../../middlewares/authorization.middleware');
const {
  listArticulos,
  getArticulo,
  createArticulo,
  updateArticulo,
  deactivateArticulo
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
  activo: z.boolean().optional()
});

articuloRouter.get('/', authenticateJwt, async (req, res, next) => {
  try {
    const empresaId = typeof req.query.empresaId === 'string' ? req.query.empresaId : null;
    const data = await listArticulos(empresaId);
    return res.json({ success: true, data, requestId: req.requestId });
  } catch (error) {
    return next(error);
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
    const data = await createArticulo(parsed.data);
    return res.status(201).json({ success: true, data, requestId: req.requestId });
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
    const data = await updateArticulo(req.params.id, parsed.data);
    if (!data) {
      return res.status(404).json({
        success: false,
        error: { code: 'ARTICLE_NOT_FOUND', message: 'Article not found' },
        requestId: req.requestId
      });
    }

    return res.json({ success: true, data, requestId: req.requestId });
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
