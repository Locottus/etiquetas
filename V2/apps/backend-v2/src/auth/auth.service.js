'use strict';

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { randomUUID } = require('node:crypto');

const DEMO_COMPANY_CODE = 'V2-DEMO-MULTIPROVIDER';
const DUMMY_PASSWORD_HASH = bcrypt.hashSync('invalid-v2-login-password', 10);

function createAuthService({ database, jwtSecret, expiresIn = '8h', demoMode = false }) {
  if (typeof jwtSecret !== 'string' || Buffer.byteLength(jwtSecret) < 32) {
    throw new Error('V2_JWT_SECRET must contain at least 32 bytes.');
  }

  async function ensureAccount({ email, password, displayName, role, companyId = null }) {
    if (!email || !password || Buffer.byteLength(password) < 12) {
      throw new Error(`A strong bootstrap password is required for ${role}.`);
    }

    const normalizedEmail = email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(password, 12);
    await database.query(`
      INSERT INTO app_users (id, email, password_hash, display_name, role, company_id)
      VALUES ($1::uuid, $2, $3, $4, $5, $6::uuid)
      ON CONFLICT DO NOTHING
    `, [randomUUID(), normalizedEmail, passwordHash, displayName, role, companyId]);

    const existing = await database.query(
      'SELECT role, company_id::text AS "companyId" FROM app_users WHERE LOWER(email) = $1',
      [normalizedEmail]
    );
    const user = existing.rows[0];
    if (!user || user.role !== role || (user.companyId ?? null) !== companyId) {
      throw new Error(`Bootstrap account ${normalizedEmail} is already assigned to a different role or company.`);
    }
  }

  async function bootstrapUsers(environment = process.env) {
    await ensureAccount({
      email: environment.V2_BOOTSTRAP_ADMIN_EMAIL,
      password: environment.V2_BOOTSTRAP_ADMIN_PASSWORD,
      displayName: 'Platform administrator',
      role: 'platform_admin',
    });

    if (!demoMode) return;

    const companyResult = await database.query(
      'SELECT id::text FROM companies WHERE code = $1',
      [DEMO_COMPANY_CODE]
    );
    const companyId = companyResult.rows[0]?.id;
    if (!companyId) throw new Error('Demo company must be seeded before the demo customer account.');

    await ensureAccount({
      email: environment.V2_DEMO_CUSTOMER_EMAIL,
      password: environment.V2_DEMO_CUSTOMER_PASSWORD,
      displayName: 'Demo customer',
      role: 'customer',
      companyId,
    });
  }

  async function login(email, password) {
    const normalizedEmail = email.trim().toLowerCase();
    const result = await database.query(`
      SELECT user_account.id::text, user_account.email, user_account.password_hash AS "passwordHash",
             user_account.token_version AS "tokenVersion",
             user_account.display_name AS "displayName", user_account.role,
             user_account.company_id::text AS "companyId", user_account.active,
             user_account.valid_from AS "validFrom", user_account.valid_until AS "validUntil",
             company.name AS "companyName", company.status AS "companyStatus"
      FROM app_users AS user_account
      LEFT JOIN companies AS company ON company.id = user_account.company_id
      WHERE LOWER(user_account.email) = $1
      LIMIT 1
    `, [normalizedEmail]);
    const user = result.rows[0] ?? null;
    const passwordMatches = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);
    const now = Date.now();
    const withinValidity = user &&
      (!user.validFrom || now >= new Date(user.validFrom).getTime()) &&
      (!user.validUntil || now <= new Date(user.validUntil).getTime());
    const companyIsActive = user?.role !== 'customer' || user.companyStatus === 'active';

    if (!user || !passwordMatches || !user.active || !withinValidity || !companyIsActive) {
      return null;
    }

    const token = jwt.sign(
      {
        sub: user.id,
        email: user.email,
        role: user.role,
        companyId: user.companyId,
        tokenVersion: user.tokenVersion ?? 0,
      },
      jwtSecret,
      {
        algorithm: 'HS256',
        expiresIn,
        issuer: 'fast-price-v2',
        audience: 'fast-price-v2',
      }
    );

    await database.query('UPDATE app_users SET last_login_at = NOW() WHERE id = $1::uuid', [user.id]);
    return {
      accessToken: token,
      tokenType: 'Bearer',
      expiresIn,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        role: user.role,
        companyId: user.companyId,
        companyName: user.companyName ?? null,
      },
    };
  }

  async function getProfile(userId) {
    const result = await database.query(`
      SELECT user_account.id::text, user_account.email,
             user_account.display_name AS "displayName", user_account.role,
             user_account.company_id::text AS "companyId", company.name AS "companyName"
      FROM app_users AS user_account
      LEFT JOIN companies AS company ON company.id = user_account.company_id
      WHERE user_account.id = $1::uuid AND user_account.active = TRUE
        AND user_account.valid_from <= NOW()
        AND (user_account.valid_until IS NULL OR user_account.valid_until >= NOW())
    `, [userId]);

    return result.rows[0] ?? null;
  }

  return { bootstrapUsers, login, getProfile };
}

module.exports = { createAuthService };