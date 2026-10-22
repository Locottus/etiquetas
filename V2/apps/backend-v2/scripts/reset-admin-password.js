'use strict';

const bcrypt = require('bcryptjs');
const { createUserService } = require('../src/users/users.service');

async function resetAdminPassword(client, email, password) {
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    throw new Error('Provide a valid administrator email.');
  }
  await client.query('BEGIN');
  try {
    const result = await client.query(`
      SELECT id::text, role, active FROM app_users
      WHERE lower(email) = $1 FOR UPDATE
    `, [email.trim().toLowerCase()]);
    if (result.rows.length !== 1 || result.rows[0].role !== 'platform_admin' || !result.rows[0].active) {
      throw new Error('Expected exactly one existing active platform administrator. No account was created or enabled.');
    }
    const id = result.rows[0].id;
    await createUserService(client).updatePassword(id, password);
    const verification = await client.query('SELECT password_hash FROM app_users WHERE id = $1::uuid', [id]);
    if (!verification.rows[0] || !await bcrypt.compare(password, verification.rows[0].password_hash)) {
      throw new Error('Password verification failed.');
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

async function main() {
  if (process.argv.length !== 3 || process.stdin.isTTY) {
    throw new Error('Usage: pipe the new password through stdin to reset-admin-password.js <email>. Do not pass passwords as arguments.');
  }
  let input = '';
  for await (const chunk of process.stdin) {
    input += chunk.toString('utf8');
    if (Buffer.byteLength(input, 'utf8') > 80) throw new Error('Password input is too long.');
  }
  const password = input.replace(/\r?\n$/, '');
  const { pool } = require('../src/db/pool');
  if (!pool) throw new Error('Configure the V2 database before running recovery.');
  try {
    const client = await pool.connect();
    try {
      await resetAdminPassword(client, process.argv[2], password);
      console.log('Administrator password reset and verified. Previous sessions have been revoked.');
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error('Administrator recovery failed:', error.message);
    process.exitCode = 1;
  });
}

module.exports = { resetAdminPassword };
