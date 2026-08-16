const express = require('express');
const { z } = require('zod');
const { authenticateJwt } = require('../../middlewares/auth.middleware');
const { requireAdmin } = require('../../middlewares/authorization.middleware');
const { getSetting } = require('../providers/provider-setting.service');
const { authenticateZkongProvider, listZkongAccessPoints, syncLabelToZkong } = require('../providers/provider.service');
const {
  listAccessPoints,
  getAccessPoint,
  syncAccessPointsFromZkong,
  assignLabelToAccessPoint,
  getLabelAccessPointAssignment
} = require('./access-point.service');
const { getLabel } = require('../labels/label.service');

const accessPointRouter = express.Router();

const syncSchema = z.object({
  empresaId: z.string().uuid(),
  tiendaId: z.string().uuid()
});

const assignSchema = z.object({
  labelId: z.string().uuid(),
  accessPointId: z.string().uuid(),
  syncToZkong: z.boolean().optional()
});

const assignBulkSchema = z.object({
  labelIds: z.array(z.string().uuid()).min(1).max(500),
  accessPointId: z.string().uuid(),
  syncToZkong: z.boolean().optional()
});

function sanitizeSettingValue(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const text = String(value).trim();
  return text.length > 0 ? text : null;
}

async function resolveZkongCredentials(overrides = {}) {
  const [account, password, baseUrl, language] = await Promise.all([
    getSetting('zkong.account'),
    getSetting('zkong.password'),
    getSetting('zkong.baseUrl'),
    getSetting('zkong.language')
  ]);

  const merged = {
    account: sanitizeSettingValue(overrides?.account) || sanitizeSettingValue(account?.value),
    password: sanitizeSettingValue(overrides?.password) || sanitizeSettingValue(password?.value),
    baseUrl: sanitizeSettingValue(overrides?.baseUrl) || sanitizeSettingValue(baseUrl?.value),
    language: sanitizeSettingValue(overrides?.language) || sanitizeSettingValue(language?.value)
  };

  if (!merged.account || !merged.password) {
    const error = new Error('ZKONG credentials are not configured. Save account/password in Settings first.');
    error.code = 'ZKONG_CREDENTIALS_MISSING';
    throw error;
  }

  return merged;
}

accessPointRouter.get('/', authenticateJwt, async (req, res) => {
  try {
    const empresaId = typeof req.query.empresaId === 'string' ? req.query.empresaId : null;
    const tiendaId = typeof req.query.tiendaId === 'string' ? req.query.tiendaId : null;

    return res.json({ success: true, data: await listAccessPoints(empresaId, tiendaId), requestId: req.requestId });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'ACCESS_POINTS_LIST_FAILED', message: error.message || 'Unable to list access points' },
      requestId: req.requestId
    });
  }
});

accessPointRouter.post('/sync', authenticateJwt, requireAdmin, async (req, res) => {
  const parsed = syncSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: parsed.error.message },
      requestId: req.requestId
    });
  }

  try {
    const credentials = await resolveZkongCredentials(req.body?.credentials || {});

    const data = await syncAccessPointsFromZkong({
      empresaId: parsed.data.empresaId,
      tiendaId: parsed.data.tiendaId,
      listFn: async (storeId) => listZkongAccessPoints(credentials, { storeId }, null, async (innerCredentials) => authenticateZkongProvider(innerCredentials))
    });

    return res.json({ success: true, data, requestId: req.requestId });
  } catch (error) {
    const statusCode = error?.code === 'ZKONG_CREDENTIALS_MISSING' ? 400 : 502;
    return res.status(statusCode).json({
      success: false,
      error: {
        code: error?.code || 'ACCESS_POINTS_SYNC_FAILED',
        message: error.message || 'Unable to sync access points'
      },
      requestId: req.requestId
    });
  }
});

accessPointRouter.get('/label/:labelId', authenticateJwt, async (req, res) => {
  try {
    const assignment = await getLabelAccessPointAssignment(req.params.labelId);
    return res.json({ success: true, data: assignment, requestId: req.requestId });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'LABEL_ACCESS_POINT_FETCH_FAILED', message: error.message || 'Unable to load label access point assignment' },
      requestId: req.requestId
    });
  }
});

accessPointRouter.post('/assign', authenticateJwt, requireAdmin, async (req, res) => {
  const parsed = assignSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: parsed.error.message },
      requestId: req.requestId
    });
  }

  try {
    const syncToZkong = parsed.data.syncToZkong !== false;
    const label = await getLabel(parsed.data.labelId);
    if (!label) {
      return res.status(404).json({
        success: false,
        error: { code: 'LABEL_NOT_FOUND', message: 'Label not found' },
        requestId: req.requestId
      });
    }

    let syncResult = null;
    let syncError = null;
    if (syncToZkong) {
      try {
        const credentials = await resolveZkongCredentials(req.body?.credentials || {});
        const accessPoint = await getAccessPoint(parsed.data.accessPointId);
        if (!accessPoint) {
          return res.status(404).json({
            success: false,
            error: { code: 'ACCESS_POINT_NOT_FOUND', message: 'Access point not found' },
            requestId: req.requestId
          });
        }

        const apMac = accessPoint.apMac || null;
        const providerPayload = await syncLabelToZkong(label, credentials, null, async (innerCredentials) => authenticateZkongProvider(innerCredentials), { apMac });

        syncResult = {
          success: true,
          providerCode: providerPayload?.batchImport?.code ?? null,
          message: providerPayload?.batchImport?.message || (providerPayload?.warnings || []).join(' | ') || 'Synchronized successfully',
          payload: providerPayload
        };
      } catch (error) {
        syncError = error;
        syncResult = {
          success: false,
          providerCode: error?.details?.providerCode ?? null,
          message: error?.message || 'Unable to sync label to ZKONG',
          payload: error?.details || null
        };
      }
    }

    const assignment = await assignLabelToAccessPoint({
      labelId: parsed.data.labelId,
      accessPointId: parsed.data.accessPointId,
      syncResult
    });

    if (syncError) {
      return res.status(502).json({
        success: false,
        error: {
          code: syncError?.code || 'ZKONG_SYNC_FAILED',
          message: syncError?.message || 'Unable to sync label to ZKONG',
          details: syncError?.details || null
        },
        data: assignment,
        requestId: req.requestId
      });
    }

    return res.json({ success: true, data: assignment, requestId: req.requestId });
  } catch (error) {
    return res.status(502).json({
      success: false,
      error: {
        code: error?.code || 'LABEL_ACCESS_POINT_ASSIGN_FAILED',
        message: error.message || 'Unable to assign label to access point',
        details: error?.details || null
      },
      requestId: req.requestId
    });
  }
});

accessPointRouter.post('/assign-bulk', authenticateJwt, requireAdmin, async (req, res) => {
  const parsed = assignBulkSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: parsed.error.message },
      requestId: req.requestId
    });
  }

  try {
    const syncToZkong = parsed.data.syncToZkong !== false;
    const accessPoint = await getAccessPoint(parsed.data.accessPointId);
    if (!accessPoint) {
      return res.status(404).json({
        success: false,
        error: { code: 'ACCESS_POINT_NOT_FOUND', message: 'Access point not found' },
        requestId: req.requestId
      });
    }

    let credentials = null;
    if (syncToZkong) {
      credentials = await resolveZkongCredentials(req.body?.credentials || {});
    }

    let successCount = 0;
    let failCount = 0;
    const results = [];

    for (const labelId of parsed.data.labelIds) {
      try {
        const label = await getLabel(labelId);
        if (!label) {
          failCount += 1;
          results.push({
            labelId,
            success: false,
            code: 'LABEL_NOT_FOUND',
            message: 'Label not found'
          });
          continue;
        }

        let syncResult = null;
        if (syncToZkong) {
          try {
            const providerPayload = await syncLabelToZkong(
              label,
              credentials,
              null,
              async (innerCredentials) => authenticateZkongProvider(innerCredentials),
              { apMac: accessPoint.apMac || null }
            );

            syncResult = {
              success: true,
              providerCode: providerPayload?.batchImport?.code ?? null,
              message: providerPayload?.batchImport?.message || (providerPayload?.warnings || []).join(' | ') || 'Synchronized successfully',
              payload: providerPayload
            };
          } catch (error) {
            syncResult = {
              success: false,
              providerCode: error?.details?.providerCode ?? null,
              message: error?.message || 'Unable to sync label to ZKONG',
              payload: error?.details || null
            };
          }
        }

        const assignment = await assignLabelToAccessPoint({
          labelId,
          accessPointId: parsed.data.accessPointId,
          syncResult
        });

        if (syncResult && !syncResult.success) {
          failCount += 1;
          results.push({
            labelId,
            success: false,
            code: 'ZKONG_SYNC_FAILED',
            message: syncResult.message,
            assignment
          });
          continue;
        }

        successCount += 1;
        results.push({
          labelId,
          success: true,
          message: 'Assigned successfully',
          assignment
        });
      } catch (error) {
        failCount += 1;
        results.push({
          labelId,
          success: false,
          code: error?.code || 'LABEL_ACCESS_POINT_ASSIGN_FAILED',
          message: error?.message || 'Unable to assign label to access point',
          details: error?.details || null
        });
      }
    }

    const hasFailures = failCount > 0;
    return res.status(hasFailures ? 207 : 200).json({
      success: !hasFailures,
      data: {
        total: parsed.data.labelIds.length,
        successCount,
        failCount,
        results
      },
      requestId: req.requestId
    });
  } catch (error) {
    return res.status(502).json({
      success: false,
      error: {
        code: error?.code || 'LABEL_ACCESS_POINT_ASSIGN_BULK_FAILED',
        message: error.message || 'Unable to assign labels in bulk',
        details: error?.details || null
      },
      requestId: req.requestId
    });
  }
});

module.exports = { accessPointRouter };
