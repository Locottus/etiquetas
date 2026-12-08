'use strict';

const { Router } = require('express');
const rateLimit = require('express-rate-limit');

function createNotificationsRouter({ service, authenticate }) {
  const router = Router();
  router.use(authenticate);
  router.get('/preferences', async (request, response, next) => {
    try { response.json(await service.getPreferences(request.auth.sub)); }
    catch (error) { next(error); }
  });
  router.patch('/preferences', rateLimit({
    windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false,
  }), async (request, response, next) => {
    try {
      if (typeof request.body?.informationalEnabled !== 'boolean') {
        return response.status(400).json({ code: 'INVALID_NOTIFICATION_PREFERENCES' });
      }
      response.json(await service.setPreferences(request.auth.sub, request.body.informationalEnabled));
    } catch (error) { next(error); }
  });
  return router;
}

module.exports = { createNotificationsRouter };
