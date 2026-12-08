'use strict';

const bcrypt = require('bcryptjs');
const { randomUUID } = require('node:crypto');

class UserError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validateUserId(id) {
  if (typeof id !== 'string' || !uuidPattern.test(id)) {
    throw new UserError(400, 'INVALID_USER_ID', 'Invalid user identifier.');
  }
}

function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 12 || Buffer.byteLength(password, 'utf8') > 72) {
    throw new UserError(400, 'INVALID_PASSWORD', 'Password must contain at least 12 characters and at most 72 UTF-8 bytes.');
  }
}

function createUserService(database, notifications = null, logger = console) {
  async function notify(args) {
    if (!notifications) return;
    try { await notifications.notify(args); }
    catch (error) {
      logger.error('User notification could not be queued', { type: args.type, userId: args.recipientUserId, code: error.code ?? error.name });
    }
  }
  async function listUsers(offset) {
    const result = await database.query(`
      SELECT u.id::text, u.email, u.display_name AS "displayName", u.role,
             u.company_id::text AS "companyId", c.name AS "companyName", u.active
      FROM app_users u LEFT JOIN companies c ON c.id = u.company_id
      ORDER BY u.created_at DESC, u.id LIMIT 51 OFFSET $1
    `, [offset]);
    return { users: result.rows.slice(0, 50), hasMore: result.rows.length > 50 };
  }

  async function listCompanies() {
    const result = await database.query("SELECT id::text, name FROM companies WHERE status = 'active' ORDER BY name, id");
    return { companies: result.rows };
  }

  async function createUser(input) {
    const { email, displayName, password, role, companyId = null } = input ?? {};
    if (typeof email !== 'string' || email.trim().length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
        typeof displayName !== 'string' || !displayName.trim() || displayName.trim().length > 180 ||
        !['platform_admin', 'customer'].includes(role)) {
      throw new UserError(400, 'INVALID_USER', 'Provide a valid email, display name and role.');
    }
    validatePassword(password);
    if (role === 'platform_admin' && companyId !== null) {
      throw new UserError(400, 'INVALID_COMPANY', 'Platform administrators cannot be assigned to a company.');
    }
    if (role === 'customer') {
      if (typeof companyId !== 'string' || !uuidPattern.test(companyId)) {
        throw new UserError(400, 'INVALID_COMPANY', 'Customers require an active company.');
      }
    }
    const hash = await bcrypt.hash(password, 12);
    try {
      const result = await database.query(`
        INSERT INTO app_users (id, email, password_hash, display_name, role, company_id)
        SELECT $1::uuid, $2, $3, $4, $5::varchar, $6::uuid
        WHERE $5::varchar = 'platform_admin' OR EXISTS (
          SELECT 1 FROM companies WHERE id = $6::uuid AND status = 'active'
        )
        RETURNING id::text, email, display_name AS "displayName", role,
                  company_id::text AS "companyId", active
      `, [randomUUID(), email.trim().toLowerCase(), hash, displayName.trim(), role, companyId]);
      if (!result.rows.length) {
        throw new UserError(400, 'INVALID_COMPANY', 'Customers require an active company.');
      }
      await notify({ type: 'user.invited', recipientUserId: result.rows[0].id, companyId: result.rows[0].companyId });
      return { user: result.rows[0] };
    } catch (error) {
      if (error.code === '23505') {
        throw new UserError(409, 'USER_EMAIL_EXISTS', 'A user with this email already exists.');
      }
      throw error;
    }
  }

  async function updatePassword(userId, password, currentPassword, verifyCurrent = false) {
    validateUserId(userId);
    validatePassword(password);
    let previousHash = null;
    if (verifyCurrent) {
      if (typeof currentPassword !== 'string' || !currentPassword || Buffer.byteLength(currentPassword) > 72) {
        throw new UserError(400, 'INVALID_CURRENT_PASSWORD', 'Provide the current password.');
      }
      const existing = await database.query('SELECT password_hash FROM app_users WHERE id = $1::uuid', [userId]);
      previousHash = existing.rows[0]?.password_hash;
      if (!previousHash || !await bcrypt.compare(currentPassword, previousHash)) {
        throw new UserError(400, 'CURRENT_PASSWORD_INCORRECT', 'The current password is incorrect.');
      }
    }
    const hash = await bcrypt.hash(password, 12);
    const result = await database.query(`
      UPDATE app_users SET password_hash = $2, token_version = token_version + 1, updated_at = NOW()
      WHERE id = $1::uuid AND ($3::text IS NULL OR password_hash = $3)
      RETURNING id::text, company_id::text AS "companyId"
    `, [userId, hash, previousHash]);
    if (!result.rows.length) {
      throw new UserError(verifyCurrent ? 409 : 404,
        verifyCurrent ? 'PASSWORD_CHANGED_CONCURRENTLY' : 'USER_NOT_FOUND',
        verifyCurrent ? 'Password changed concurrently. Sign in again.' : 'User not found.');
    }
    await notify({ type: 'password.changed', recipientUserId: result.rows[0].id ?? userId, companyId: result.rows[0].companyId ?? null });
  }

  return { listUsers, listCompanies, createUser, updatePassword };
}

module.exports = { createUserService, UserError };
