const express = require('express');
const { authenticateJwt } = require('../../middlewares/auth.middleware');
const { requireAdmin } = require('../../middlewares/authorization.middleware');
const { authenticateZkongProvider, buildZkongSyncPayload, resolveZkongTenant, buildZkongSyncDiagnostics, listZkongStores, syncLabelToZkong } = require('./provider.service');

const providerRouter = express.Router();

providerRouter.post('/zkong/auth', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const payload = await authenticateZkongProvider(req.body || {});
    const tenant = resolveZkongTenant(payload, req.body || {});
    const syncPayload = buildZkongSyncPayload(req.body?.label || {}, tenant);
    return res.json({
      success: true,
      data: {
        ...payload,
        syncPayload
      },
      requestId: req.requestId
    });
  } catch (error) {
    return res.status(502).json({
      success: false,
      error: {
        code: 'PROVIDER_AUTH_FAILED',
        message: error.message || 'Unable to authenticate with ZKONG'
      },
      requestId: req.requestId
    });
  }
});

providerRouter.post('/zkong/sync-label', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const result = await syncLabelToZkong(req.body?.label || {}, req.body?.credentials || {}, null, async (credentials) => authenticateZkongProvider(credentials));
    return res.json({ success: true, data: result, requestId: req.requestId });
  } catch (error) {
    return res.status(502).json({
      success: false,
      error: {
        code: 'PROVIDER_SYNC_FAILED',
        message: error.message || 'Unable to sync label with ZKONG'
      },
      requestId: req.requestId
    });
  }
});

providerRouter.post('/zkong/diagnostics', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const diagnostics = await buildZkongSyncDiagnostics(req.body?.label || {}, req.body?.credentials || {}, async (credentials) => authenticateZkongProvider(credentials));
    return res.json({ success: true, data: diagnostics, requestId: req.requestId });
  } catch (error) {
    return res.status(502).json({
      success: false,
      error: {
        code: 'PROVIDER_DIAGNOSTICS_FAILED',
        message: error.message || 'Unable to build ZKONG diagnostics'
      },
      requestId: req.requestId
    });
  }
});

providerRouter.post('/zkong/stores', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const stores = await listZkongStores(req.body?.credentials || {}, null, async (credentials) => authenticateZkongProvider(credentials));
    return res.json({ success: true, data: stores, requestId: req.requestId });
  } catch (error) {
    return res.status(502).json({
      success: false,
      error: {
        code: 'PROVIDER_STORES_FAILED',
        message: error.message || 'Unable to query ZKONG stores'
      },
      requestId: req.requestId
    });
  }
});

module.exports = { providerRouter };