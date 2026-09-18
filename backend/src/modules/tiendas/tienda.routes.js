const express = require('express');
const { authenticateJwt } = require('../../middlewares/auth.middleware');
const { requireTenantAccess, requireTenantOwnership } = require('../../middlewares/authorization.middleware');
const { listTiendas, getTienda } = require('./tienda.service');

const tiendaRouter = express.Router();

tiendaRouter.get('/', authenticateJwt, requireTenantAccess, async (req, res, next) => {
  try {
    const requestedEmpresaId = typeof req.query.empresaId === 'string' ? req.query.empresaId : null;
    const empresaId = requestedEmpresaId || req.tenant || null;
    if (!requireTenantOwnership(req, res, empresaId)) {
      return;
    }
    return res.json({ success: true, data: await listTiendas(empresaId), requestId: req.requestId });
  } catch (error) { next(error); }
});

tiendaRouter.get('/:id', authenticateJwt, requireTenantAccess, async (req, res, next) => {
  try {
    const data = await getTienda(req.params.id);
    if (!data) {
      return res.status(404).json({ success: false, error: { code: 'STORE_NOT_FOUND', message: 'Store not found' }, requestId: req.requestId });
    }
    if (!requireTenantOwnership(req, res, data.empresaId)) {
      return;
    }
    return res.json({ success: true, data, requestId: req.requestId });
  } catch (error) { next(error); }
});

module.exports = { tiendaRouter };