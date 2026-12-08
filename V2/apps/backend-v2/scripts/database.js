'use strict';

const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { pool } = require('../src/db/pool');
const { assertMigrationsCurrent } = require('./migration-status');

const dbDirectory = path.resolve(__dirname, '../../../infrastructure/db');

async function main() {
  const action = process.argv[2];
  if (!['check', 'init', 'migrate'].includes(action)) throw new Error('Use database.js check, init or migrate [--apply].');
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
      throw new Error('Schema changes require a dedicated V2_DB_SCHEMA other than public.');
    }
    if (action === 'migrate') {
      if (process.argv.includes('--require-current')) {
        if (process.argv.includes('--apply')) throw new Error('--require-current cannot be combined with --apply.');
        await assertMigrationsCurrent(client, path.join(dbDirectory, 'migrations'));
        return;
      }
      const history = (await client.query("SELECT to_regclass('esl_schema_migrations') IS NOT NULL AS present")).rows[0].present;
      const migrations = [];
      for (const name of ['011_multiprovider_product_sync.sql', '012_email_delivery.sql', '013_routing_integrity.sql', '014_label_resource_assignments.sql', '015_workspace_import_observability.sql', '016_admin_entity_lifecycle.sql', '017_pricing_promotions_domain.sql', '018_price_processing_leases.sql', '019_pricing_idempotency.sql', '020_ai_assistant.sql', '021_promotion_lifecycle_audit.sql', '022_price_list_assignments.sql', '023_notifications.sql', '024_password_recovery.sql']) {
        const sql = await readFile(path.join(dbDirectory, 'migrations', name), 'utf8');
        const checksum = createHash('sha256').update(sql.replace(/\r\n/g, '\n')).digest('hex');
        const previous = history ? (await client.query('SELECT checksum FROM esl_schema_migrations WHERE name = $1', [name])).rows[0] : null;
        if (previous && previous.checksum !== checksum) throw new Error(`Applied migration checksum differs: ${name}`);
        console.log('Migration status:', { name, applied: Boolean(previous), mode: process.argv.includes('--apply') ? 'apply' : 'read-only' });
        if (!previous) migrations.push({ name, sql, checksum });
      }
      if (!migrations.length || !process.argv.includes('--apply')) return;
      const sessions = await client.query("SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND application_name = 'fast-price-v2' AND pid <> pg_backend_pid()");
      if (sessions.rowCount) throw new Error('Stop all V2 API and worker instances and take a backup before applying this migration.');
      await client.query('BEGIN');
      try {
        await client.query("SELECT pg_advisory_xact_lock(hashtextextended(current_schema() || ':schema-migration', 0))");
        await client.query('CREATE TABLE IF NOT EXISTS esl_schema_migrations (name TEXT PRIMARY KEY, checksum VARCHAR(64) NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())');
        for (const migration of migrations) {
          const previous = (await client.query('SELECT checksum FROM esl_schema_migrations WHERE name = $1', [migration.name])).rows[0];
          if (previous) {
            if (previous.checksum !== migration.checksum) throw new Error(`Migration changed concurrently: ${migration.name}`);
            continue;
          }
          await client.query(migration.sql.replace(/^\s*(BEGIN|COMMIT);/gm, ''));
          await client.query('INSERT INTO esl_schema_migrations (name, checksum) VALUES ($1, $2)', [migration.name, migration.checksum]);
        }
        await client.query('COMMIT');
        console.log('Migration applied. Deploy the matching backend before reopening traffic.');
      } catch (error) { await client.query('ROLLBACK'); throw error; }
      return;
    }
    const baseline = await readFile(path.join(dbDirectory, 'fast-price-v2.schema.sql'), 'utf8');
    const providerSeed = await readFile(path.join(dbDirectory, 'seeds/001_zkong_provider.sql'), 'utf8');
    const auditMigration = await readFile(path.join(dbDirectory, 'migrations/004_platform_admin_customer_access_audit.sql'), 'utf8');
    const passwordMigration = await readFile(path.join(dbDirectory, 'migrations/005_user_password_sessions.sql'), 'utf8');
    const multiproviderMigration = await readFile(path.join(dbDirectory, 'migrations/011_multiprovider_product_sync.sql'), 'utf8');
    const emailMigration = await readFile(path.join(dbDirectory, 'migrations/012_email_delivery.sql'), 'utf8');
    const routingMigration = await readFile(path.join(dbDirectory, 'migrations/013_routing_integrity.sql'), 'utf8');
    const assignmentMigration = await readFile(path.join(dbDirectory, 'migrations/014_label_resource_assignments.sql'), 'utf8');
    const workflowMigration = await readFile(path.join(dbDirectory, 'migrations/015_workspace_import_observability.sql'), 'utf8');
    const lifecycleMigration = await readFile(path.join(dbDirectory, 'migrations/016_admin_entity_lifecycle.sql'), 'utf8');
    const pricingMigration = await readFile(path.join(dbDirectory, 'migrations/017_pricing_promotions_domain.sql'), 'utf8');
    const priceLeaseMigration = await readFile(path.join(dbDirectory, 'migrations/018_price_processing_leases.sql'), 'utf8');
    const pricingIdempotencyMigration = await readFile(path.join(dbDirectory, 'migrations/019_pricing_idempotency.sql'), 'utf8');
    const aiAssistantMigration = await readFile(path.join(dbDirectory, 'migrations/020_ai_assistant.sql'), 'utf8');
    const promotionLifecycleMigration = await readFile(path.join(dbDirectory, 'migrations/021_promotion_lifecycle_audit.sql'), 'utf8');
    const priceListAssignmentsMigration = await readFile(path.join(dbDirectory, 'migrations/022_price_list_assignments.sql'), 'utf8');
    const notificationsMigration = await readFile(path.join(dbDirectory, 'migrations/023_notifications.sql'), 'utf8');
    const passwordRecoveryMigration = await readFile(path.join(dbDirectory, 'migrations/024_password_recovery.sql'), 'utf8');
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
      await client.query(multiproviderMigration.replace(/^\s*(BEGIN|COMMIT);/gm, ''));
      await client.query(emailMigration.replace(/^\s*(BEGIN|COMMIT);/gm, ''));
      await client.query(routingMigration.replace(/^\s*(BEGIN|COMMIT);/gm, ''));
      await client.query(assignmentMigration.replace(/^\s*(BEGIN|COMMIT);/gm, ''));
      await client.query(workflowMigration.replace(/^\s*(BEGIN|COMMIT);/gm, ''));
      await client.query(lifecycleMigration.replace(/^\s*(BEGIN|COMMIT);/gm, ''));
      await client.query(pricingMigration.replace(/^\s*(BEGIN|COMMIT);/gm, ''));
      await client.query(priceLeaseMigration.replace(/^\s*(BEGIN|COMMIT);/gm, ''));
      await client.query(pricingIdempotencyMigration.replace(/^\s*(BEGIN|COMMIT);/gm, ''));
      await client.query(aiAssistantMigration.replace(/^\s*(BEGIN|COMMIT);/gm, ''));
      await client.query(promotionLifecycleMigration.replace(/^\s*(BEGIN|COMMIT);/gm, ''));
      await client.query(priceListAssignmentsMigration.replace(/^\s*(BEGIN|COMMIT);/gm, ''));
      await client.query(notificationsMigration.replace(/^\s*(BEGIN|COMMIT);/gm, ''));
      await client.query(passwordRecoveryMigration.replace(/^\s*(BEGIN|COMMIT);/gm, ''));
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
