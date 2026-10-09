'use strict';

const jwt = require('jsonwebtoken');

function createAuthenticationMiddleware({ jwtSecret, database }) {
  return async function authenticate(request, response, next) {
    const authorization = request.get('authorization') ?? '';
    const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';

    if (!token) {
      return response.status(401).type('application/problem+json').json({
        type: 'https://errors.fast-price.com/authentication-required',
        title: 'Authentication required',
        status: 401,
        code: 'AUTH_MISSING_TOKEN',
        correlationId: request.correlationId,
      });
    }

    let claims;
    try {
      claims = jwt.verify(token, jwtSecret, {
        algorithms: ['HS256'],
        issuer: 'fast-price-v2',
        audience: 'fast-price-v2',
      });
    } catch {
      return response.status(401).type('application/problem+json').json({
        type: 'https://errors.fast-price.com/invalid-token',
        title: 'Invalid or expired token',
        status: 401,
        code: 'AUTH_INVALID_TOKEN',
        correlationId: request.correlationId,
      });
    }

    try {
      const result = await database.query(`
        SELECT user_account.role, user_account.company_id::text AS "companyId",
               user_account.token_version AS "tokenVersion",
               company.status AS "companyStatus"
        FROM app_users AS user_account
        LEFT JOIN companies AS company ON company.id = user_account.company_id
        WHERE user_account.id = $1::uuid AND user_account.active = TRUE
          AND user_account.valid_from <= NOW()
          AND (user_account.valid_until IS NULL OR user_account.valid_until >= NOW())
      `, [claims.sub]);
      const currentUser = result.rows[0];
      if (
        !currentUser || currentUser.role !== claims.role ||
        (currentUser.tokenVersion ?? 0) !== (claims.tokenVersion ?? 0) ||
        (currentUser.companyId ?? null) !== (claims.companyId ?? null) ||
        (currentUser.role === 'customer' && currentUser.companyStatus !== 'active')
      ) {
        return response.status(401).type('application/problem+json').json({
          type: 'https://errors.fast-price.com/session-revoked',
          title: 'Account is no longer active',
          status: 401,
          code: 'AUTH_SESSION_REVOKED',
          correlationId: request.correlationId,
        });
      }

      request.auth = { ...claims, role: currentUser.role, companyId: currentUser.companyId ?? null };
      next();
    } catch (error) {
      next(error);
    }
  };
}

function requireRoles(...roles) {
  return function authorize(request, response, next) {
    if (!request.auth || !roles.includes(request.auth.role)) {
      return response.status(403).type('application/problem+json').json({
        type: 'https://errors.fast-price.com/forbidden',
        title: 'Insufficient role',
        status: 403,
        code: 'AUTH_FORBIDDEN',
        correlationId: request.correlationId,
      });
    }

    next();
  };
}

module.exports = { createAuthenticationMiddleware, requireRoles };