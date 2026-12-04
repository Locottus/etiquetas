'use strict';

const { readdir, readFile } = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');

async function assertMigrationsCurrent(client, migrationDirectory) {
  const files = (await readdir(migrationDirectory))
    .filter((name) => name.endsWith('.sql'))
    .map((name) => {
      const match = /^(\d{3,})_.+\.sql$/.exec(name);
      if (!match) throw new Error(`Invalid migration filename: ${name}`);
      return { name, number: Number(match[1]) };
    })
    .filter(({ number }) => number >= 11)
    .sort((a, b) => a.number - b.number || a.name.localeCompare(b.name));

  if (!files.length) throw new Error('No tracked migrations found in release.');
  for (let i = 1; i < files.length; i += 1) {
    if (files[i - 1].number === files[i].number) {
      throw new Error(`Duplicate migration number: ${files[i].number}`);
    }
  }

  const historyExists = (await client.query(
    "SELECT to_regclass('esl_schema_migrations') IS NOT NULL AS present"
  )).rows[0].present;
  if (!historyExists) throw new Error('Migration history is missing.');

  const history = (await client.query('SELECT name, checksum FROM esl_schema_migrations')).rows;
  const applied = new Map(history.map(({ name, checksum }) => [name, checksum]));
  const names = new Set(files.map(({ name }) => name));
  for (const { name } of history) {
    const match = /^(\d{3,})_.+\.sql$/.exec(name);
    if (match && Number(match[1]) >= 11 && !names.has(name)) {
      throw new Error(`Applied migration missing from release: ${name}`);
    }
  }

  const pending = [];
  for (const { name } of files) {
    const sql = await readFile(path.join(migrationDirectory, name), 'utf8');
    const checksum = createHash('sha256').update(sql.replace(/\r\n/g, '\n')).digest('hex');
    if (!applied.has(name)) pending.push(name);
    else if (applied.get(name) !== checksum) throw new Error(`Applied migration checksum differs: ${name}`);
  }
  if (pending.length) throw new Error(`Pending migrations: ${pending.join(', ')}`);
  console.log(`Migration status: ${files.length} tracked migrations are current.`);
}

module.exports = { assertMigrationsCurrent };
