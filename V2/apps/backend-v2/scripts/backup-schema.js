'use strict';

const { spawnSync } = require('node:child_process');
const { mkdir, readFile, writeFile } = require('node:fs/promises');
const { createHash } = require('node:crypto');
const path = require('node:path');
const os = require('node:os');
const { pool } = require('../src/db/pool');
const { getPoolConfig } = require('../src/db/config');

async function main() {
  const config = getPoolConfig();
  const schema = process.env.V2_DB_SCHEMA;
  if (!pool || !config?.host || !schema || schema === 'public') throw new Error('Backup requires explicit database fields and a dedicated V2_DB_SCHEMA.');
  const source = (await pool.query(`SELECT current_database() AS database, current_schema() AS schema,
    current_setting('server_version_num')::int AS version, (SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()) AS tls`)).rows[0];
  if (source.schema !== schema || !source.tls || !config.ssl?.rejectUnauthorized) throw new Error('Verified TLS and the intended schema are required.');
  const directory = path.join(os.tmpdir(), 'esl-v2-backups');
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const name = `${schema}-${new Date().toISOString().replace(/[:.]/g, '-')}.dump`;
  const image = `postgres:${Math.floor(source.version / 10000)}-alpine`;
  const certificate = path.resolve(__dirname, '../../../', process.env.V2_DB_SSL_CA);
  const environment = { ...process.env, PGHOST: config.host, PGPORT: String(config.port), PGDATABASE: config.database,
    PGUSER: config.user, PGPASSWORD: config.password, PGSSLMODE: 'verify-full', PGSSLROOTCERT: '/certs/rds.pem' };
  const args = ['run', '--rm'];
  for (const key of ['PGHOST', 'PGPORT', 'PGDATABASE', 'PGUSER', 'PGPASSWORD', 'PGSSLMODE', 'PGSSLROOTCERT']) args.push('--env', key);
  args.push('--mount', `type=bind,source=${directory},target=/backup`, '--mount', `type=bind,source=${certificate},target=/certs/rds.pem,readonly`,
    image, 'pg_dump', '--format=custom', '--no-owner', '--no-acl', '--lock-wait-timeout=10000', `--schema=${schema}`, `--file=/backup/${name}`);
  const result = spawnSync('docker', args, { env: environment, stdio: 'inherit' });
  if (result.error || result.status !== 0) throw new Error('PostgreSQL backup did not complete successfully.');
  const file = path.join(directory, name);
  const contents = await readFile(file);
  const manifest = { file, schema, database: source.database, serverVersion: source.version, tlsVerified: true, image,
    bytes: contents.length, sha256: createHash('sha256').update(contents).digest('hex'), createdAt: new Date().toISOString() };
  await writeFile(`${file}.json`, JSON.stringify(manifest, null, 2), { mode: 0o600 });
  console.log('Verified-TLS backup created:', manifest);
}

main().catch((error) => { console.error('Schema backup failed:', error.code ?? error.name, error.message); process.exitCode = 1; })
  .finally(async () => { if (pool) await pool.end(); });