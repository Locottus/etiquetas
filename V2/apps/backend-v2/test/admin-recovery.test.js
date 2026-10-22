'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { resetAdminPassword } = require('../scripts/reset-admin-password');

const id = '11111111-1111-4111-8111-111111111111';

function database(account, verificationFails = false) {
  const calls = [];
  let hash;
  return {
    calls,
    async query(sql, parameters) {
      calls.push({ sql, parameters });
      if (sql.includes('FOR UPDATE')) return { rows: account ? [account] : [] };
      if (sql.includes('UPDATE app_users')) {
        hash = parameters[1];
        assert.match(sql, /token_version = token_version \+ 1/);
        return { rows: [{ id }] };
      }
      if (sql.startsWith('SELECT password_hash')) {
        return { rows: verificationFails ? [] : [{ password_hash: hash }] };
      }
      return { rows: [] };
    }
  };
}

test('recovery resets only the existing admin, verifies the hash and commits', async () => {
  const db = database({ id, role: 'platform_admin', active: true });
  await resetAdminPassword(db, ' Admin@Example.com ', 'test-recovery-password');
  assert.deepEqual(db.calls[1].parameters, ['admin@example.com']);
  assert.equal(db.calls.at(-1).sql, 'COMMIT');
  assert.equal(db.calls.filter(call => call.sql.includes('UPDATE app_users')).length, 1);
});

test('recovery rejects missing, inactive and customer accounts without updating', async () => {
  for (const account of [null, { id, role: 'customer', active: true }, { id, role: 'platform_admin', active: false }]) {
    const db = database(account);
    await assert.rejects(resetAdminPassword(db, 'admin@example.com', 'test-recovery-password'), /existing active platform administrator/);
    assert.equal(db.calls.at(-1).sql, 'ROLLBACK');
    assert.equal(db.calls.some(call => call.sql.includes('UPDATE app_users')), false);
  }
});

test('recovery rolls back invalid passwords and failed verification', async () => {
  const db = database({ id, role: 'platform_admin', active: true });
  await assert.rejects(resetAdminPassword(db, 'admin@example.com', 'short'), { code: 'INVALID_PASSWORD' });
  assert.equal(db.calls.at(-1).sql, 'ROLLBACK');
  const failed = database({ id, role: 'platform_admin', active: true }, true);
  await assert.rejects(resetAdminPassword(failed, 'admin@example.com', 'test-recovery-password'), /verification failed/);
  assert.equal(failed.calls.at(-1).sql, 'ROLLBACK');
});

test('recovery rejects malformed emails before accessing the database', async () => {
  const db = database(null);
  await assert.rejects(resetAdminPassword(db, 'invalid', 'test-recovery-password'), /valid administrator email/);
  assert.equal(db.calls.length, 0);
});
