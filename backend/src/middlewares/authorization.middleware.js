function requireAdmin(req, res, next) {
  if (!req.user || req.user.es_administrador !== true) {
    return res.status(403).json({
      success: false,
      error: {
        code: 'AUTH_FORBIDDEN',
        message: 'Administrator access required'
      },
      requestId: req.requestId
    });
  }

  return next();
}

function requireTenantAccess(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      error: {
        code: 'AUTH_MISSING_TOKEN',
        message: 'Authorization token required'
      },
      requestId: req.requestId
    });
  }

  req.tenant = req.user.empresa_id || req.user.company_id || null;
  return next();
}

module.exports = { requireAdmin, requireTenantAccess };