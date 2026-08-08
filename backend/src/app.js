const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const pinoHttp = require('pino-http');

const { healthRouter } = require('./modules/health/health.routes');
const { authRouter } = require('./modules/auth/auth.routes');
const { requestIdMiddleware } = require('./middlewares/request-id.middleware');
const { errorHandler } = require('./middlewares/error-handler.middleware');

const app = express();

app.use(requestIdMiddleware);
app.use(
  pinoHttp({
    customProps(req) {
      return { requestId: req.requestId };
    }
  })
);
app.use(
  helmet({
    crossOriginResourcePolicy: false
  })
);
app.use(
  cors({
    origin:
      process.env.CORS_ORIGIN?.split(',').map((value) => value.trim()) ??
      process.env.CORS_ORIGINS?.split(',').map((value) => value.trim()) ??
      ['http://localhost:4200'],
    credentials: true
  })
);
app.use(
  rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: true,
    legacyHeaders: false
  })
);
app.use(express.json({ limit: '1mb' }));

app.get('/api/v1', (req, res) => {
  res.json({
    success: true,
    data: {
      name: 'esl-backend',
      version: '0.1.0'
    },
    requestId: req.requestId
  });
});

app.use('/api/v1/health', healthRouter);
app.use('/api/v1/auth', authRouter);

app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: {
      code: 'RESOURCE_NOT_FOUND',
      message: 'Resource not found'
    },
    requestId: req.requestId
  });
});

app.use(errorHandler);

module.exports = { app };