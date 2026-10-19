'use strict';

const { randomUUID } = require('node:crypto');
const { pool } = require('../src/db/pool');
const { saveConnectionSecret } = require('../src/adapters/connection-secrets');
const { createProductionProviderRegistry } = require('../src/adapters/production-registry');

// Usage: ZKONG_ACCOUNT=... ZKONG_PASSWORD=... node scripts/zkong-connection.js <companyId> "<connection name>"
// Secrets are read from the environment only so they never appear in shell history or argv.
async function main() {
  const [companyId, name] = process.argv.slice(2);
  const { ZKONG_ACCOUNT: account, ZKONG_PASSWORD: password } = process.env;
  if (!companyId || !name || !account || !password) {
    throw new Error('Provide <companyId> "<name>" and ZKONG_ACCOUNT/ZKONG_PASSWORD in the environment.');
  }
  if (!pool) throw new Error('Configure V2_DB_HOST or DATABASE_URL before accessing the database.');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const provider = (await client.query("SELECT id FROM esl_providers WHERE code = 'zkong' AND active")).rows[0];
    if (!provider) throw new Error("Provider 'zkong' is not seeded or is inactive.");

    const config = { account, baseUrl: 'https://esl-eu.zkong.com', language: 'en' };
    const existing = (await client.query(
      'SELECT id FROM esl_connections WHERE company_id = $1 AND provider_id = $2 AND name = $3 FOR UPDATE',
      [companyId, provider.id, name],
    )).rows[0];
    const connectionId = existing?.id ?? randomUUID();
    if (existing) {
      await client.query('UPDATE esl_connections SET config = $2, updated_at = NOW() WHERE id = $1', [connectionId, config]);
    } else {
      await client.query(
        "INSERT INTO esl_connections (id, company_id, provider_id, name, status, config) VALUES ($1, $2, $3, $4, 'action_required', $5)",
        [connectionId, companyId, provider.id, name, config],
      );
    }
    const { secretVersion } = await saveConnectionSecret(client, { connectionId, companyId, secret: { password } });

    const adapter = createProductionProviderRegistry({ db: client }).resolve('zkong');
    const result = await adapter.testConnection({ connection: { id: connectionId, companyId, secretVersion, config } });
    const ready = result.status === 'ready';
    await client.query(
      `UPDATE esl_connections SET status = $2, last_test_at = NOW(), last_test_status = $3, last_error_code = $4 WHERE id = $1`,
      [connectionId, ready ? 'active' : 'action_required', result.status, result.errorCode ?? null],
    );
    await client.query('COMMIT');
    console.log('ZKONG connection saved:', { connectionId, secretVersion, status: result.status, errorCode: result.errorCode ?? null });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

main().catch((error) => {
  console.error('ZKONG connection command failed:', error.code || error.name, error.message);
  process.exitCode = 1;
}).finally(async () => {
  if (pool) await pool.end();
});
