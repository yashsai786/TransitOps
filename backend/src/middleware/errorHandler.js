import { logger } from '../utils/logger.js';

/**
 * Centralized Global Error Handler Middleware
 * Catches all sync and async unhandled errors forwarded by next(err).
 * Formats errors into a unified API response schema without exposing stack traces or raw database internals.
 */
export const errorHandler = (err, req, res, next) => {
  if (
    err instanceof SyntaxError &&
    (err.status === 400 || err.statusCode === 400) &&
    err.type === 'entity.parse.failed'
  ) {
    logger.warn(`Malformed JSON [${req.id || 'N/A'}] - ${err.message}`);
    return res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON request body.'
      }
    });
  }

  if (err.type === 'entity.too.large' || err.status === 413 || err.statusCode === 413) {
    logger.warn(`Payload Too Large [${req.id || 'N/A'}]`);
    return res.status(413).json({
      success: false,
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request payload exceeds the maximum allowed size.'
      }
    });
  }

  const statusCode = err.statusCode || err.status || (res.statusCode !== 200 ? res.statusCode : 500);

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
