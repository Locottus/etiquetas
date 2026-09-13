const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const pinoHttp = require('pino-http');

const { healthRouter } = require('./modules/health/health.routes');
const { authRouter } = require('./modules/auth/auth.routes');
const { empresaRouter } = require('./modules/empresas/empresa.routes');
const { labelRouter } = require('./modules/labels/label.routes');
const { articuloRouter } = require('./modules/articulos/articulo.routes');
const { tiendaRouter } = require('./modules/tiendas/tienda.routes');
const { departamentoRouter } = require('./modules/departamentos/departamento.routes');
const { providerRouter } = require('./modules/providers/provider.routes');
const { providerSettingRouter } = require('./modules/providers/provider-setting.routes');
const { accessPointRouter } = require('./modules/access-points/access-point.routes');
const { templateRouter } = require('./modules/templates/template.routes');
const { uiTextCustomizationRouter } = require('./modules/ui-text-customizations/ui-text-customizations.routes');
const { fieldVisibilityRouter } = require('./modules/field-visibility/field-visibility.routes');
const { requestIdMiddleware } = require('./middlewares/request-id.middleware');
const { errorHandler } = require('./middlewares/error-handler.middleware');

const app = express();

function parseCorsOrigins(rawOrigins) {
  if (!rawOrigins) {
    return [];
  }

  return rawOrigins
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function isAllowedOrigin(origin, allowedOrigins) {
  if (!origin) {
    return true;
  }

  if (allowedOrigins.length === 0) {
    return true;
  }

  if (allowedOrigins.includes('*')) {
    return true;
  }

  let originUrl;
  try {
    originUrl = new URL(origin);
  } catch {
    return false;
  }

  return allowedOrigins.some((allowedOrigin) => {
    if (allowedOrigin.includes('*')) {
      const wildcardMatch = allowedOrigin.match(/^(https?:\/\/)?\*\.(.+)$/i);
      if (!wildcardMatch) {
        return false;
      }

      const [, expectedProtocol, expectedHost] = wildcardMatch;
      if (expectedProtocol && originUrl.protocol !== expectedProtocol.toLowerCase()) {
        return false;
      }

      return (
        originUrl.hostname === expectedHost || originUrl.hostname.endsWith(`.${expectedHost}`)
      );
    }

    return origin === allowedOrigin;
  });
}

const allowedCorsOrigins = parseCorsOrigins(
  process.env.CORS_ORIGINS ||
    'http://localhost:4200,http://localhost:4201,http://localhost:4300,https://*.fast-price.com,https://fast-price.com'
);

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
    origin(origin, callback) {
      if (isAllowedOrigin(origin, allowedCorsOrigins)) {
        return callback(null, true);
      }

      return callback(new Error('CORS origin not allowed'));
    },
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
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));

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
app.use('/api/v1/empresas', empresaRouter);
app.use('/api/v1/labels', labelRouter);
app.use('/api/v1/articles', articuloRouter);
app.use('/api/v1/stores', tiendaRouter);
app.use('/api/v1/departments', departamentoRouter);
app.use('/api/v1/providers', providerRouter);
app.use('/api/v1/provider-settings', providerSettingRouter);
app.use('/api/v1/access-points', accessPointRouter);
app.use('/api/v1/templates', templateRouter);
app.use('/api/v1/ui-text-customizations', uiTextCustomizationRouter);
app.use('/api/v1/field-visibility', fieldVisibilityRouter);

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