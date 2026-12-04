import rateLimit from 'express-rate-limit';

const parsePositiveInt = (raw, fallback) => {
  if (raw !== undefined && /^\d+$/.test(String(raw).trim())) {
    const parsed = Number.parseInt(String(raw).trim(), 10);
    if (Number.isSafeInteger(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return fallback;
};

const createAuthRateLimiter = ({ windowMs, max, message, skipSuccessfulRequests = false }) => {
  return rateLimit({
    windowMs,
    max,
    skipSuccessfulRequests,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message
        }
      });
    }
  });
};

// Login limiter: counts failed/malformed attempts (default: 10 per 15 minutes per IP)
export const loginRateLimiter = createAuthRateLimiter({
  windowMs: parsePositiveInt(process.env.RATE_LIMIT_LOGIN_WINDOW_MS, 15 * 60 * 1000),
  max: parsePositiveInt(process.env.RATE_LIMIT_LOGIN_MAX, 10),
  skipSuccessfulRequests: true,
  message: 'Too many failed login attempts. Please wait 15 minutes before trying again.'
});

// Registration limiter: default 5 attempts per hour per IP
export const registerRateLimiter = createAuthRateLimiter({
  windowMs: parsePositiveInt(process.env.RATE_LIMIT_REGISTER_WINDOW_MS, 60 * 60 * 1000),
  max: parsePositiveInt(process.env.RATE_LIMIT_REGISTER_MAX, 5),
  message: 'Too many registration attempts from this IP. Please try again later.'
});

// Admin provisioning limiter: default 5 attempts per hour per IP
export const provisionAdminRateLimiter = createAuthRateLimiter({
  windowMs: parsePositiveInt(process.env.RATE_LIMIT_PROVISION_WINDOW_MS, 60 * 60 * 1000),
  max: parsePositiveInt(process.env.RATE_LIMIT_PROVISION_MAX, 5),
  message: 'Too many administrative provisioning attempts. Please try again later.'
});
