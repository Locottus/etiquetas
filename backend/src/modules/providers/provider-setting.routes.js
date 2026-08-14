const express = require('express');
const z = require('zod');
const { authenticateJwt } = require('../../middlewares/auth.middleware');
const { requireAdmin } = require('../../middlewares/authorization.middleware');
const { listSettings, getSetting, saveSetting, saveSettings } = require('./provider-setting.service');

const providerSettingRouter = express.Router();
const bulkSaveSchema = z.object({
  settings: z.array(
    z.object({
      name: z.string().min(1),
      value: z.string()
    })
  ).min(1)
});

providerSettingRouter.get('/', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    return res.json({ success: true, data: await listSettings(), requestId: req.requestId });
  } catch (error) { next(error); }
});

providerSettingRouter.get('/:name', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const data = await getSetting(req.params.name);
    if (!data) {
      return res.status(404).json({ success: false, error: { code: 'SETTING_NOT_FOUND', message: 'Setting not found' }, requestId: req.requestId });
    }
    return res.json({ success: true, data, requestId: req.requestId });
  } catch (error) { next(error); }
});

providerSettingRouter.put('/:name', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const value = typeof req.body?.value === 'string' ? req.body.value : '';
    return res.json({ success: true, data: await saveSetting(req.params.name, value), requestId: req.requestId });
  } catch (error) { next(error); }
});

providerSettingRouter.put('/', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const parsed = bulkSaveSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parsed.error.message },
        requestId: req.requestId
      });
    }

    const data = await saveSettings(parsed.data.settings);
    return res.json({ success: true, data, requestId: req.requestId });
  } catch (error) { next(error); }
});

module.exports = { providerSettingRouter };