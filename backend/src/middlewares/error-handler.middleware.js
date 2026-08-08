function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  const status = err.statusCode || 500;
  const message = status >= 500 ? 'Internal server error' : err.message;

  res.status(status).json({
    success: false,
    error: {
      code: err.code || 'INTERNAL_ERROR',
      message
    },
    requestId: req.requestId
  });
}

module.exports = { errorHandler };