import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import RevokedToken from '../models/RevokedToken.js';

/**
 * Derive a deterministic SHA-256 hex fingerprint for a token's jti claim.
 */
export const hashTokenId = (jti) => {
  return crypto.createHash('sha256').update(String(jti)).digest('hex');
};

/**
 * Authentication Middleware: authenticateToken
 * Verifies the incoming Bearer JWT token in the Authorization header.
 * Attaches the authenticated, active user document to req.user.
 */
export const authenticateToken = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'Access denied. No authentication token provided in Authorization header.'
        }
      });
    }

    const token = authHeader.split(' ')[1];

    if (!token) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'INVALID_TOKEN_FORMAT',
          message: 'Malformed token. Format must be: Bearer <token>'
        }
      });
    }

    const jwtSecret = process.env.JWT_SECRET?.trim();
    if (!jwtSecret) {
      const configError = new Error('Server authentication configuration is incomplete.');
      configError.statusCode = 500;
      configError.code = 'SERVER_CONFIG_ERROR';
      return next(configError);
    }

    let decoded;
    try {
      decoded = jwt.verify(token, jwtSecret);
    } catch (jwtError) {
      if (jwtError.name === 'TokenExpiredError') {
        return res.status(401).json({
          success: false,
          error: {
            code: 'TOKEN_EXPIRED',
            message: 'Authentication token has expired. Please sign in again.'
          }
        });
      }

      return res.status(401).json({
        success: false,
        error: {
          code: 'INVALID_TOKEN',
          message: 'Invalid authentication token.'
        }
      });
    }

    if (!decoded?.jti || typeof decoded.jti !== 'string') {
      return res.status(401).json({
        success: false,
        error: {
          code: 'TOKEN_INVALIDATED',
          message: 'Session token is outdated. Please sign in again.'
        }
      });
    }

    const isRevoked = await RevokedToken.exists({
      tokenHash: hashTokenId(decoded.jti)
    });
    if (isRevoked) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'TOKEN_REVOKED',
          message: 'Authentication token has been revoked. Please sign in again.'
        }
      });
    }

    // Verify user still exists in database and is active
    const user = await User.findById(decoded.id).populate('role');

    if (!user) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'USER_NOT_FOUND',
          message: 'The user belonging to this token no longer exists.'
        }
      });
    }

    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'ACCOUNT_DEACTIVATED',
          message: 'This account has been deactivated. Please contact an administrator.'
        }
      });
    }

    // Attach authenticated user and session metadata to request
    req.user = user;
    req.auth = {
      jti: decoded.jti,
      exp: decoded.exp
    };
    next();
  } catch (error) {
    next(error);
  }
};

