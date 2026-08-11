const express = require('express');
const { authenticateJwt } = require('../../middlewares/auth.middleware');
const { requireAdmin } = require('../../middlewares/authorization.middleware');
const { authenticateZkongProvider, buildZkongSyncPayload, syncLabelToZkong } = require('./provider.service');

const providerRouter = express.Router();

providerRouter.post('/zkong/auth', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const payload = await authenticateZkongProvider(req.body || {});
    const syncPayload = buildZkongSyncPayload(req.body?.label || {});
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

module.exports = { providerRouter };