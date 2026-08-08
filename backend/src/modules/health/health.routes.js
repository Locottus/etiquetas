const express = require('express');

const { healthcheck } = require('../../config/database');

const healthRouter = express.Router();

healthRouter.get('/', async (req, res, next) => {
  try {
    await healthcheck();

    res.json({
      success: true,
      data: {
        status: 'ok',
        service: 'esl-backend',
        database: 'up',
        timestamp: new Date().toISOString()
      },
      requestId: req.requestId
    });
  } catch (error) {
    next(error);
  }
});

module.exports = { healthRouter };