const { query } = require('../../config/database');

async function findUserByEmail(email) {
  const result = await query(
    `
      SELECT id, email, full_name, password_hash, is_active, roles
      FROM users
      WHERE email = $1
      LIMIT 1
    `,
    [email]
  );

  return result.rows[0] ?? null;
}

module.exports = { findUserByEmail };