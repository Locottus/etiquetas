const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const { randomUUID } = require('crypto');

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME || 'esl_portal',
  user: process.env.DB_USER || 'esl_user',
  password: process.env.DB_PASSWORD || 'esl_pass',
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000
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