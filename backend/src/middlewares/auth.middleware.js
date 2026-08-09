const jwt = require('jsonwebtoken');

function authenticateJwt(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (!token) {
    return res.status(401).json({
      success: false,
      error: { code: 'AUTH_MISSING_TOKEN', message: 'Authorization token required' },
      requestId: req.requestId
    });
  }

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET || 'development-only-secret-change-me', {
      issuer: 'esl-portal'
    });
    next();
  } catch {
    return res.status(401).json({
      success: false,
      error: { code: 'AUTH_INVALID_TOKEN', message: 'Invalid or expired token' },
      requestId: req.requestId
    });
  }
}

module.exports = { authenticateJwt };
