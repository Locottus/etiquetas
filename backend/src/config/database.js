const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const { randomUUID } = require('crypto');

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

const pool = new Pool({
  host: process.env.DB_HOST || 'etiquetas.cixokaweuiik.us-east-1.rds.amazonaws.com',
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME || 'postgres',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'Super!2026-Latam-rd-gt',
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
  ssl: sslConfig
});

async function query(text, params) {
  return pool.query(text, params);
}

async function healthcheck() {
  await query('SELECT 1');
}

async function initializeDatabase() {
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
  await pool.end();
}

module.exports = {
  pool,
  query,
  healthcheck,
  initializeDatabase,
  closeDatabase
};