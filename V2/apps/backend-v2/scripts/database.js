'use strict';

const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { pool } = require('../src/db/pool');

const dbDirectory = path.resolve(__dirname, '../../../infrastructure/db');

async function main() {
  const action = process.argv[2];
  if (!['check', 'init'].includes(action)) throw new Error('Use database.js check or init.');
  if (!pool) throw new Error('Configure V2_DB_HOST or DATABASE_URL before accessing the database.');
  const client = await pool.connect();
  try {
    const result = await client.query(`
      SELECT current_database() AS database, current_schema() AS schema,
             (SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()) AS tls
    `);
    console.log('Database connection:', result.rows[0]);
    if (action === 'check') return;

    const schema = process.env.V2_DB_SCHEMA;
    if (!schema || schema === 'public') {
      throw new Error('db:init requires a dedicated V2_DB_SCHEMA other than public.');
    }
    const baseline = await readFile(path.join(dbDirectory, 'fast-price-v2.schema.sql'), 'utf8');
    const providerSeed = await readFile(path.join(dbDirectory, 'seeds/001_zkong_provider.sql'), 'utf8');
    const auditMigration = await readFile(path.join(dbDirectory, 'migrations/004_platform_admin_customer_access_audit.sql'), 'utf8');
    const passwordMigration = await readFile(path.join(dbDirectory, 'migrations/005_user_password_sessions.sql'), 'utf8');
    await client.query('BEGIN');
    try {
      await client.query(`CREATE SCHEMA IF NOT EXISTS "${schema}"`);
      const existing = await client.query(`
        SELECT c.relname FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = $1
      `, [schema]);
      if (existing.rowCount > 0) {
        throw new Error('V2 schema is not empty. Review existing tables and apply only pending migrations; db:init does not upgrade existing schemas.');
      }
      await client.query(baseline);
      await client.query(providerSeed);
      await client.query(auditMigration.replace(/^\s*(BEGIN|COMMIT);/gm, ''));
      await client.query(passwordMigration.replace(/^\s*(BEGIN|COMMIT);/gm, ''));
      await client.query('COMMIT');
      console.log('V2 schema initialized, including authentication and admin access audit. No demo data was inserted.');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  } finally {
    client.release();
  }
}

main().catch((error) => {
  console.error('V2 database command failed:', error.code || error.name, error.message);
  process.exitCode = 1;
}).finally(async () => {
  if (pool) await pool.end();
});
