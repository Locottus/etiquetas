'use strict';

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { createHash, randomBytes, randomUUID } = require('node:crypto');
const { transaction } = require('../demo/simulator-bindings');

const DEMO_COMPANY_CODE = 'V2-DEMO-MULTIPROVIDER';
const DUMMY_PASSWORD_HASH = bcrypt.hashSync('invalid-v2-login-password', 10);

function createAuthService({
  database, jwtSecret, expiresIn = '8h', demoMode = false,
  notifications = null, environment = process.env, logger = console,
}) {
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

  async function requestPasswordReset(email, correlationId) {
    const normalizedEmail = email.trim().toLowerCase();
    const token = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const eventId = randomUUID();
    const reset = await transaction(database, async (client) => {
      await client.query("DELETE FROM esl_password_reset_tokens WHERE expires_at < NOW() - INTERVAL '30 days'");
      const user = (await client.query(`SELECT user_account.id::text, user_account.company_id::text AS "companyId",
          user_account.role, user_account.active, user_account.valid_from AS "validFrom", user_account.valid_until AS "validUntil"
        FROM app_users AS user_account LEFT JOIN companies AS company ON company.id = user_account.company_id
        WHERE LOWER(user_account.email) = $1 AND user_account.active
          AND user_account.valid_from <= NOW() AND (user_account.valid_until IS NULL OR user_account.valid_until >= NOW())
          AND (user_account.role <> 'customer' OR company.status = 'active')
        FOR UPDATE OF user_account`, [normalizedEmail])).rows[0];
      if (!user) return null;
      const requests = Number((await client.query(`SELECT COUNT(*)::int AS count FROM esl_password_reset_tokens
        WHERE user_id = $1::uuid AND created_at > NOW() - INTERVAL '1 hour'`, [user.id])).rows[0].count);
      if (requests >= 3) return null;
      await client.query(`UPDATE esl_password_reset_tokens SET used_at = NOW()
        WHERE user_id = $1::uuid AND used_at IS NULL`, [user.id]);
      await client.query(`INSERT INTO esl_password_reset_tokens (user_id, token_hash, expires_at)
        VALUES ($1::uuid, $2, NOW() + INTERVAL '30 minutes')`, [user.id, tokenHash]);
      return user;
    });

    if (reset && notifications) {
      try {
        const portalUrl = reset.role === 'platform_admin'
          ? environment.V2_ADMIN_URL
          : environment.V2_CUSTOMER_URL;
        const baseUrl = new URL(portalUrl ?? (reset.role === 'platform_admin'
          ? 'http://localhost:4202'
          : 'http://localhost:4203'));
        if (baseUrl.protocol !== 'https:' && baseUrl.hostname !== 'localhost' && baseUrl.hostname !== '127.0.0.1') {
          throw Object.assign(new Error('Customer portal URL must use HTTPS.'), { code: 'CUSTOMER_URL_NOT_SECURE' });
        }
        const resetUrl = new URL('/', baseUrl);
        resetUrl.searchParams.set('resetToken', token);
        const result = await notifications.notify({
          type: 'password.reset',
          companyId: reset.companyId,
          recipientUserId: reset.id,
          eventId,
          correlationId,
          data: { resetUrl: resetUrl.toString(), expiresIn: '30 minutos' },
        });
        if (result.failed) logger.error('Password recovery email could not be queued', { userId: reset.id, code: 'NOTIFICATION_EMAIL_QUEUE_FAILED' });
      } catch (error) {
        logger.error('Password recovery email could not be queued', { userId: reset.id, code: error.code ?? error.name });
      }
    }
    return { accepted: true };
  }

  async function resetPassword(token, password) {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)
      || typeof password !== 'string' || password.length < 12 || Buffer.byteLength(password, 'utf8') > 72) return false;
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await transaction(database, async (client) => {
      const consumed = (await client.query(`UPDATE esl_password_reset_tokens SET used_at = NOW()
        WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW() RETURNING user_id::text AS id`, [tokenHash])).rows[0];
      if (!consumed) return null;
      return (await client.query(`UPDATE app_users SET password_hash = $2, token_version = token_version + 1, updated_at = NOW()
        WHERE id = $1::uuid AND active AND valid_from <= NOW() AND (valid_until IS NULL OR valid_until >= NOW())
        RETURNING id::text, company_id::text AS "companyId"`, [consumed.id, passwordHash])).rows[0] ?? null;
    });
    if (user && notifications) {
      try { await notifications.notify({ type: 'password.changed', recipientUserId: user.id, companyId: user.companyId }); }
      catch (error) { logger.error('Password change notification could not be queued', { userId: user.id, code: error.code ?? error.name }); }
    }
    return Boolean(user);
  }

  return { bootstrapUsers, login, getProfile, requestPasswordReset, resetPassword };
}

module.exports = { createAuthService };