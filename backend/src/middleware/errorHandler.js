import { logger } from '../utils/logger.js';

/**
 * Centralized Global Error Handler Middleware
 * Catches all sync and async unhandled errors forwarded by next(err).
 * Formats errors into a unified API response schema without exposing stack traces or raw database internals.
 */
export const errorHandler = (err, req, res, next) => {
  const statusCode = err.statusCode || (res.statusCode !== 200 ? res.statusCode : 500);

  logger.error(`Unhandled Error [${req.id || 'N/A'}] - ${err.message}`, err.stack);

  const safeMessage =
    statusCode >= 500 && !err.isOperational
      ? 'An unexpected server error occurred.'
      : err.message || 'An unexpected server error occurred.';

  res.status(statusCode).json({
    success: false,
    error: {
      code: err.code || 'INTERNAL_SERVER_ERROR',
      message: safeMessage
    }
  });
};
