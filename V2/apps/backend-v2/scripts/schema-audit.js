'use strict';

const { pool } = require('../src/db/pool');
const { assertRuntimeSchema } = require('../src/db/schema-health');

async function main() {
  if (!pool) throw new Error('Database configuration is required.');
  const version = (await pool.query(`SELECT current_database() AS database, current_schema() AS schema,
    current_setting('server_version') AS version, (SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()) AS tls`)).rows[0];
  console.log('Database:', version);
  try { console.log('Runtime schema:', await assertRuntimeSchema(pool)); }
  catch (error) { console.log('Runtime schema:', { ready: false, code: error.code }); }
  console.log('Business counts:', (await pool.query(`SELECT
    (SELECT COUNT(*)::int FROM companies) AS companies, (SELECT COUNT(*)::int FROM stores) AS stores,
    (SELECT COUNT(*)::int FROM esl_connections) AS connections, (SELECT COUNT(*)::int FROM labels) AS labels,
    (SELECT COUNT(*)::int FROM product_label_bindings WHERE status IN ('pending','active')) AS reservations`)).rows[0]);
  console.log('API sessions:', (await pool.query(`SELECT application_name, state, COUNT(*)::int AS sessions FROM pg_stat_activity
    WHERE datname = current_database() AND application_name = 'fast-price-v2' AND pid <> pg_backend_pid()
    GROUP BY application_name,state`)).rows);
  console.log('Duplicate canonical product codes:', (await pool.query(`SELECT COUNT(*)::int AS groups FROM (
    SELECT company_id,store_id,COALESCE(NULLIF(gtin,''),NULLIF(sku,'')) AS code FROM products
    WHERE status = 'active' AND COALESCE(NULLIF(gtin,''),NULLIF(sku,'')) IS NOT NULL
    GROUP BY company_id,store_id,COALESCE(NULLIF(gtin,''),NULLIF(sku,'')) HAVING COUNT(*) > 1
  ) AS duplicates`)).rows[0].groups);
}

main().catch((error) => { console.error('Schema audit failed:', error.code ?? error.name); process.exitCode = 1; })
  .finally(async () => { if (pool) await pool.end(); });