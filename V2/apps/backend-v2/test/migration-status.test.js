'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, writeFile, unlink, rmdir } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { assertMigrationsCurrent } = require('../scripts/migration-status');

async function withMigrations(files, run) {
  const directory = await mkdtemp(path.join(tmpdir(), 'v2-migrations-'));
  try {
    for (const [name, contents] of Object.entries(files)) {
      await writeFile(path.join(directory, name), contents);
    }
    await run(directory);
  } finally {
    for (const name of Object.keys(files)) await unlink(path.join(directory, name));
    await rmdir(directory);
  }
}

function client(history, present = true) {
  return {
    async query(sql) {
      if (sql.includes('to_regclass')) return { rows: [{ present }] };
      return { rows: history };
    },
  };
}

function checksum(contents) {
  return createHash('sha256').update(contents.replace(/\r\n/g, '\n')).digest('hex');
}

test('current migrations include future files and accept normalized line endings', async () => {
  const files = { '011_first.sql': 'SELECT 1;\r\n', '023_future.sql': 'SELECT 2;\n' };
  const history = Object.entries(files).map(([name, sql]) => ({ name, checksum: checksum(sql) }));
  await withMigrations(files, (directory) => assertMigrationsCurrent(client(history), directory));
});

test('pending future migrations and missing history block deployment', async () => {
  const files = { '011_first.sql': 'SELECT 1;', '023_future.sql': 'SELECT 2;' };
  const history = [{ name: '011_first.sql', checksum: checksum(files['011_first.sql']) }];
  await withMigrations(files, async (directory) => {
    await assert.rejects(assertMigrationsCurrent(client(history), directory), /Pending migrations: 023_future.sql/);
    await assert.rejects(assertMigrationsCurrent(client([], false), directory), /Migration history is missing/);
  });
});

test('changed or missing applied migrations block deployment', async () => {
  const files = { '011_first.sql': 'SELECT 1;' };
  await withMigrations(files, async (directory) => {
    await assert.rejects(
      assertMigrationsCurrent(client([{ name: '011_first.sql', checksum: 'incorrect' }]), directory),
      /checksum differs/
    );
    await assert.rejects(
      assertMigrationsCurrent(client([{ name: '023_missing.sql', checksum: 'unused' }]), directory),
      /Applied migration missing from release/
    );
  });
});
