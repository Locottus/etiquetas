const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const { randomUUID } = require('crypto');

function resolveDatabaseConfig() {
  const connectionString = process.env.DATABASE_URL || null;

  if (connectionString) {
    return {
      connectionString,
      ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false
    };
  }

  const requiredEnv = ['DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER', 'DB_PASSWORD'];
  const missing = requiredEnv.filter((name) => !process.env[name]);

  if (missing.length > 0) {
    throw new Error(`Missing required database env vars: ${missing.join(', ')}`);
  }

  const pemPath = process.env.DB_SSL_CA_PATH || path.resolve(__dirname, '../../global-bundle.pem');
  const sslConfig = (() => {
    if (process.env.DB_SSL === 'false') {
      return false;
    }

    const ssl = { rejectUnauthorized: false };
    if (fs.existsSync(pemPath)) {
      ssl.ca = fs.readFileSync(pemPath, 'utf8');
    }

    return ssl;
  })();

  return {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    ssl: sslConfig
  };
}

let pool = null;

function getPool() {
  if (!pool) {
    const config = resolveDatabaseConfig();
    pool = new Pool({
      ...(config.connectionString ? { connectionString: config.connectionString } : {
        host: config.host,
        port: config.port,
        database: config.database,
        user: config.user,
        password: config.password
      }),
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
      ssl: config.ssl
    });
  }

  return pool;
}

async function query(text, params) {
  return getPool().query(text, params);
}

async function healthcheck() {
  await query('SELECT 1');
}

async function initializeDatabase() {
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS etiqueta (
        id UUID PRIMARY KEY,
        empresa_id UUID REFERENCES empresa(id) ON DELETE CASCADE,
        codigo VARCHAR(100) NOT NULL,
        codigo_zkong VARCHAR(100),
        nombre VARCHAR(200),
        descripcion TEXT,
        estado VARCHAR(50) NOT NULL DEFAULT 'pendiente',
        item_barcode VARCHAR(100),
        store_id VARCHAR(100),
        metadata JSONB DEFAULT '{}'::jsonb,
        fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        fecha_actualizacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        fecha_sincronizacion TIMESTAMPTZ
      )
    `);

    await query(`
      CREATE TABLE IF NOT EXISTS tienda (
        id UUID PRIMARY KEY,
        empresa_id UUID REFERENCES empresa(id) ON DELETE CASCADE,
        nombre VARCHAR(200) NOT NULL,
        codigo VARCHAR(100),
        direccion TEXT,
        activo BOOLEAN NOT NULL DEFAULT TRUE,
        fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        fecha_actualizacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await query(`
      ALTER TABLE etiqueta
      ADD COLUMN IF NOT EXISTS tienda_id UUID
    `);

    await query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1
          FROM pg_constraint
          WHERE conname = 'fk_etiqueta_tienda'
        ) THEN
          ALTER TABLE etiqueta
            ADD CONSTRAINT fk_etiqueta_tienda
            FOREIGN KEY (tienda_id) REFERENCES tienda(id)
            ON UPDATE CASCADE
            ON DELETE SET NULL;
        END IF;
      END $$;
    `);

    await query(`
      CREATE TABLE IF NOT EXISTS departamento (
        id UUID PRIMARY KEY,
        empresa_id UUID REFERENCES empresa(id) ON DELETE CASCADE,
        nombre VARCHAR(200) NOT NULL,
        codigo VARCHAR(100),
        activo BOOLEAN NOT NULL DEFAULT TRUE,
        fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        fecha_actualizacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await query(`
      CREATE TABLE IF NOT EXISTS provider_setting (
        id UUID PRIMARY KEY,
        nombre VARCHAR(100) NOT NULL UNIQUE,
        valor TEXT,
        fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        fecha_actualizacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await query(`
      CREATE INDEX IF NOT EXISTS idx_etiqueta_empresa_id ON etiqueta(empresa_id)
    `);

    await query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_etiqueta_empresa_codigo ON etiqueta(empresa_id, codigo)
    `);

    await query(`
      CREATE INDEX IF NOT EXISTS idx_tienda_empresa_id ON tienda(empresa_id)
    `);

    await query(`
      CREATE INDEX IF NOT EXISTS idx_etiqueta_tienda_id ON etiqueta(tienda_id)
    `);

    await query(`
      CREATE INDEX IF NOT EXISTS idx_departamento_empresa_id ON departamento(empresa_id)
    `);
  } catch (error) {
    if (process.env.AUTH_LOCAL_FALLBACK === 'true') {
      console.warn('Database unavailable for schema bootstrap; continuing in local fallback mode', error.message);
      return;
    }

    throw error;
  }

  if (process.env.AUTH_LOCAL_FALLBACK === 'true') {
    return;
  }

  await query(
    `
      INSERT INTO tipo_usuario (id, descripcion)
      VALUES ($1, 'operador')
      ON CONFLICT (descripcion) DO NOTHING
    `,
    [randomUUID()]
  );

  await query(
    `
      INSERT INTO tipo_usuario (id, descripcion)
      VALUES ($1, 'visualizador')
      ON CONFLICT (descripcion) DO NOTHING
    `,
    [randomUUID()]
  );

  const adminTipoUsuarioResult = await query(
    `
      INSERT INTO tipo_usuario (id, descripcion)
      VALUES ($1, 'administrador')
      ON CONFLICT (descripcion) DO UPDATE
      SET descripcion = EXCLUDED.descripcion
      RETURNING id
    `,
    [randomUUID()]
  );

  const adminTipoUsuarioId = adminTipoUsuarioResult.rows[0].id;
  const email = process.env.SEED_ADMIN_EMAIL || 'admin@esl.local';
  const password = process.env.SEED_ADMIN_PASSWORD || 'admin1234';

  const existingUser = await query('SELECT id FROM usuarios WHERE usuario = $1', [email]);
  if (existingUser.rows.length === 0) {
    const hashedPassword = await bcrypt.hash(password, 10);
    await query(
      `
        INSERT INTO usuarios (
          id,
          usuario,
          clave,
          tipo_usuario,
          activo,
          es_administrador,
          fecha_inicio,
          fecha_expiracion
        )
        VALUES ($1, $2, $3, $4, TRUE, TRUE, NOW(), NULL)
      `,
      [randomUUID(), email, hashedPassword, adminTipoUsuarioId]
    );
  }
}

async function closeDatabase() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

module.exports = {
  getPool,
  resolveDatabaseConfig,
  query,
  healthcheck,
  initializeDatabase,
  closeDatabase
};