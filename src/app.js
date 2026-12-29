const express = require('express');
const healthRoutes = require('./api/routes/health.routes');
const { AppError, NotFoundError } = require('./lib/errors');

function createApp() {
  const app = express();

  app.use(express.json());

  // API v1 routes
  app.use('/api/v1', healthRoutes);

  // 404 handler using standard response envelope
  app.use((req, res, next) => {
    next(new NotFoundError(`Route not found: ${req.method} ${req.originalUrl}`));
  });

  // Global error handler using standard response envelope
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const isAppError = err instanceof AppError;
    const statusCode = isAppError ? err.statusCode : 500;
    const code = isAppError ? err.code : 'INTERNAL_ERROR';
    const message = isAppError ? err.message : 'An unexpected error occurred';

    if (!isAppError) {
      console.error('[api] Unhandled error:', err);
    }

    res.status(statusCode).json({
      data: null,
      meta: {},
      error: {
        code,
        message,
        ...(isAppError && err.details !== undefined ? { details: err.details } : {}),
      },
    });
  });

  return app;
}

const app = createApp();

module.exports = app;
module.exports.createApp = createApp;
