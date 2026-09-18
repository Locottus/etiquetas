const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');

process.env.DB_HOST = process.env.DB_HOST || 'localhost';
process.env.DB_PORT = process.env.DB_PORT || '5432';
process.env.DB_NAME = process.env.DB_NAME || 'test_db';
process.env.DB_USER = process.env.DB_USER || 'test_user';
process.env.DB_PASSWORD = process.env.DB_PASSWORD || 'test_pass';

const authRepository = require('../src/modules/auth/auth.repository');
const authService = require('../src/modules/auth/auth.service');
const { requireAdmin, requireTenantAccess, requireTenantOwnership } = require('../src/middlewares/authorization.middleware');
const { resolveDatabaseConfig } = require('../src/config/database');

test('requireAdmin rejects non-admin users', () => {
  let statusCode;
  let responseBody;
  let nextCalled = false;

  const req = { user: { es_administrador: false } };
  const res = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(body) {
      responseBody = body;
    }
  };
  const next = () => {
    nextCalled = true;
  };

  requireAdmin(req, res, next);

  assert.equal(statusCode, 403);
  assert.equal(responseBody.error.code, 'AUTH_FORBIDDEN');
  assert.equal(nextCalled, false);
});

test('requireTenantAccess allows authenticated non-admin users', () => {
  let nextCalled = false;

  const req = { user: { empresaId: 'tenant-123', es_administrador: false } };
  const res = {
    status() {
      throw new Error('should not reject an authenticated tenant user');
    },
    json() {
      throw new Error('should not reject an authenticated tenant user');
    }
  };
  const next = () => {
    nextCalled = true;
  };

  requireTenantAccess(req, res, next);

  assert.equal(req.tenant, 'tenant-123');
  assert.equal(nextCalled, true);
});

test('requireTenantOwnership allows the authenticated company', () => {
  const req = { user: { es_administrador: false }, tenant: 'company-a' };
  const res = {
    status() {
      throw new Error('should not reject the authenticated company');
    },
    json() {
      throw new Error('should not reject the authenticated company');
    }
  };

  assert.equal(requireTenantOwnership(req, res, 'company-a'), true);
});

test('requireTenantOwnership rejects a different company', () => {
  let statusCode;
  let responseBody;
  const req = { user: { es_administrador: false }, tenant: 'company-a', requestId: 'request-1' };
  const res = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(body) {
      responseBody = body;
    }
  };

  assert.equal(requireTenantOwnership(req, res, 'company-b'), false);
  assert.equal(statusCode, 403);
  assert.equal(responseBody.error.code, 'AUTH_FORBIDDEN');
});

test('authenticateUser allows non-admin customers to login', async () => {
  const findUserByEmail = test.mock.method(authRepository, 'findUserByEmail', async () => ({
    id: 'customer-123',
    usuario: 'cliente',
    tipo_usuario_id: 'customer-role',
    tipo_usuario_descripcion: 'cliente',
    activo: true,
    es_administrador: false,
    empresa_id: null,
    empresa_activo: false,
    clave: 'hashed-password',
    fecha_creacion: new Date().toISOString(),
    fecha_inicio: null,
    fecha_expiracion: null,
    empresa_nombre: null,
    empresa_direccion: null,
    empresa_telefono: null,
    empresa_pagina_web: null,
    empresa_fecha_creacion: null,
    empresa_fecha_inicio: null,
    empresa_fecha_expiracion: null,
    empresa_zkong_store_id: null,
    empresa_external_store_id: null,
    empresa_agency_id: null,
    empresa_merchant_id: null,
    empresa_merchant_name: null,
    empresa_fecha_sincronizacion: null
  }));

  const compare = test.mock.method(bcrypt, 'compare', async () => true);

  try {
    process.env.AUTH_LOCAL_FALLBACK = 'false';
    const result = await authService.authenticateUser('cliente@demo.com', 'Password123');

    assert.ok(result);
    assert.equal(result.user.esAdministrador, false);
    assert.equal(result.user.usuario, 'cliente');
  } finally {
    findUserByEmail.mock.restore();
    compare.mock.restore();
  }
});

test('resolveDatabaseConfig uses DATABASE_URL when provided', () => {
  process.env.DATABASE_URL = 'postgresql://app:secret@db.internal:5432/esl_prod';
  process.env.DB_HOST = '';
  process.env.DB_PORT = '';
  process.env.DB_NAME = '';
  process.env.DB_USER = '';
  process.env.DB_PASSWORD = '';

  const config = resolveDatabaseConfig();

  assert.equal(config.connectionString, 'postgresql://app:secret@db.internal:5432/esl_prod');
  assert.equal(config.ssl, false);
});
