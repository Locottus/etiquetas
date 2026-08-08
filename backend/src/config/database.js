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
  await query(`
    CREATE TABLE IF NOT EXISTS users (
      id UUID PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      roles TEXT[] NOT NULL DEFAULT ARRAY['platform.viewer']::TEXT[],
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const email = process.env.SEED_ADMIN_EMAIL || 'admin@esl.local';
  const password = process.env.SEED_ADMIN_PASSWORD || 'admin1234';
  const name = process.env.SEED_ADMIN_NAME || 'Administrador ESL';

  const existingUser = await query('SELECT id FROM users WHERE email = $1', [email]);
  if (existingUser.rows.length === 0) {
    const passwordHash = await bcrypt.hash(password, 10);
    await query(
      `
        INSERT INTO users (id, email, full_name, password_hash, roles)
        VALUES ($1, $2, $3, $4, ARRAY['platform.admin']::TEXT[])
      `,
      [randomUUID(), email, name, passwordHash]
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