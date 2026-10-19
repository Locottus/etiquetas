'use strict';

// Open by default (any origin, no credentials; auth is a bearer token, not cookies).
// Set V2_CORS_ORIGINS to a comma-separated exact-match list to restrict it.
function createCors(environment = process.env) {
  const configured = (environment.V2_CORS_ORIGINS ?? '').split(',').map((origin) => origin.trim()).filter(Boolean);
  const open = configured.length === 0 || configured.includes('*');
  const allowed = new Set(configured);
  return (request, response, next) => {
    const origin = request.get('origin');
    if (!origin || (!open && !allowed.has(origin))) return next();
    response.set({
      'Access-Control-Allow-Origin': open ? '*' : origin,
      ...(open ? {} : { Vary: 'Origin' }),
      'Access-Control-Expose-Headers': 'X-Correlation-Id',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Correlation-Id',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Max-Age': '600',
    });
    if (request.method === 'OPTIONS') return response.status(204).end();
    return next();
  };
}

module.exports = { createCors };
