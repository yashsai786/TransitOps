import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Role from '../models/Role.js';
import RevokedToken from '../models/RevokedToken.js';
import { hashTokenId } from '../middleware/authMiddleware.js';
import { ROLE_DEFINITIONS, ROLES } from '../config/roles.js';
import { getUserPermissions } from '../middleware/rbacMiddleware.js';
import { provisionFleetManager } from '../services/roleService.js';

const JWT_DEFAULT_EXPIRY = '7d';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_EMAIL_LENGTH = 254;
const MAX_NAME_LENGTH = 100;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

const isPlainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/**
 * Retrieve JWT signing secret from environment variables without insecure hardcoded fallbacks.
 */
const getJwtSecret = () => {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret) {
    const error = new Error('JWT_SECRET is not configured on the server.');
    error.statusCode = 500;
    error.code = 'SERVER_CONFIG_ERROR';
    throw error;
  }
  return secret;
};

/**
 * Helper to generate signed JWT token
 */
const generateToken = (userId, email, roleName) => {
  const secret = getJwtSecret();
  const expiresIn = process.env.JWT_EXPIRES_IN || JWT_DEFAULT_EXPIRY;
  const jti = crypto.randomUUID();

  return jwt.sign(
    {
      id: userId,
      email,
      role: roleName,
      jti
    },
    secret,
    { expiresIn }
  );
};

/**
 * Controller: Register a new user
 * POST /api/auth/register
 */
export const register = async (req, res, next) => {
  try {
    if (!isPlainObject(req.body)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Request body must be a valid JSON object.'
        }
      });
    }

    const { name, email, password } = req.body;

    // 1. Input Validation
    if (typeof name !== 'string' || name.trim().length === 0) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Full name is required.'
        }
      });
    }

    if (name.trim().length > MAX_NAME_LENGTH) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: `Full name cannot exceed ${MAX_NAME_LENGTH} characters.`
        }
      });
    }

    if (typeof email !== 'string' || email.trim().length === 0) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Valid email address is required.'
        }
      });
    }

    if (email.trim().length > MAX_EMAIL_LENGTH || !EMAIL_REGEX.test(email.trim())) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Please provide a valid email format.'
        }
      });
    }

    if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`
        }
      });
    }

    if (password.length > MAX_PASSWORD_LENGTH) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: `Password cannot exceed ${MAX_PASSWORD_LENGTH} characters.`
        }
      });
    }

    const normalizedEmail = email.toLowerCase().trim();

    // 2. Check for duplicate email
    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return res.status(409).json({
        success: false,
        error: {
          code: 'EMAIL_ALREADY_EXISTS',
          message: 'An account with this email address already exists.'
        }
      });
    }

    // 3. Assign safe default role (dispatcher)
    // Public registration must never grant unrestricted fleet_manager privileges
    let defaultRole = await Role.findOne({ name: ROLES.DISPATCHER });

    if (!defaultRole) {
      // Auto-initialize safe default role using centralized definition if DB hasn't been seeded yet
      const dispatcherDef = ROLE_DEFINITIONS[ROLES.DISPATCHER];
      defaultRole = await Role.create({
        name: dispatcherDef.name,
        description: dispatcherDef.description,
        permissions: dispatcherDef.permissions
      });
    }

    // 4. Hash password with bcrypt salt rounds = 10
    const saltRounds = 10;
    const passwordHash = await bcrypt.hash(password, saltRounds);

    // 5. Create user
    const newUser = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      passwordHash,
      role: defaultRole._id,
      isActive: true
    });

    // 6. Generate JWT
    const token = generateToken(newUser._id, newUser.email, defaultRole.name);

    // 7. Return sanitized response (never leak passwordHash)
    res.status(201).json({
      success: true,
      message: 'User registered successfully.',
      data: {
        user: {
          id: newUser._id,
          name: newUser.name,
          email: newUser.email,
          role: defaultRole.name,
          isActive: newUser.isActive,
          createdAt: newUser.createdAt
        },
        token
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Controller: Authenticate user & issue JWT
 * POST /api/auth/login
 */
export const login = async (req, res, next) => {
  try {
    if (!isPlainObject(req.body)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Request body must be a valid JSON object.'
        }
      });
    }

    const { email, password } = req.body;

    // 1. Strict Type & Format Validation (rejects objects, arrays, numbers, booleans, null)
    if (
      typeof email !== 'string' ||
      email.trim().length === 0 ||
      typeof password !== 'string' ||
      password.length === 0
    ) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Email and password must be non-empty strings.'
        }
      });
    }

    const trimmedEmail = email.trim();
    if (trimmedEmail.length > MAX_EMAIL_LENGTH || !EMAIL_REGEX.test(trimmedEmail)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Please provide a valid email address.'
        }
      });
    }

    if (password.length > MAX_PASSWORD_LENGTH) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: `Password cannot exceed ${MAX_PASSWORD_LENGTH} characters.`
        }
      });
    }

    const normalizedEmail = trimmedEmail.toLowerCase();

    // 2. Find user by email and populate assigned role
    const user = await User.findOne({ email: normalizedEmail }).populate('role');

    // Generic error message to prevent account enumeration / timing attacks
    if (!user) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid email or password.'
        }
      });
    }

    // 3. Verify user active status
    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'ACCOUNT_DEACTIVATED',
          message: 'This account has been deactivated. Please contact an administrator.'
        }
      });
    }

    // 4. Compare password with bcrypt hash
    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid email or password.'
        }
      });
    }

    const roleName = user.role?.name;
    if (!roleName) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'ROLE_NOT_ASSIGNED',
          message: 'Your account does not have an active role assignment.'
        }
      });
    }

    // 5. Issue JWT
    const token = generateToken(user._id, user.email, roleName);

    // 6. Return sanitized user profile & token
    res.status(200).json({
      success: true,
      message: 'Authentication successful.',
      data: {
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          role: roleName,
          isActive: user.isActive,
          createdAt: user.createdAt
        },
        token
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Controller: Get current authenticated user profile
 * GET /api/auth/me
 */
export const getCurrentUser = async (req, res, next) => {
  try {
    // req.user is set by authenticateToken middleware
    const user = req.user;

    res.status(200).json({
      success: true,
      data: {
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          role: user.role?.name || user.role,
          isActive: user.isActive,
          createdAt: user.createdAt,
          updatedAt: user.updatedAt
        }
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Controller: Logout user
 * POST /api/auth/logout
 * Explains stateless JWT discarding semantics to client.
 */
export const logout = async (req, res, next) => {
  try {
    const jti = req.auth?.jti;
    if (jti) {
      const expiresAt = req.auth.exp
        ? new Date(req.auth.exp * 1000)
        : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

      await RevokedToken.findOneAndUpdate(
        { tokenHash: hashTokenId(jti) },
        {
          $setOnInsert: {
            tokenHash: hashTokenId(jti),
            user: req.user._id,
            expiresAt
          }
        },
        { upsert: true }
      );
    }

    res.status(200).json({
      success: true,
      message: 'Logout successful. Session token has been revoked.'
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Controller: Get current authenticated user's effective permissions
 * GET /api/auth/permissions
 */
export const getCurrentUserPermissions = (req, res) => {
  const user = req.user;
  const permissions = getUserPermissions(user);
  const roleName = user.role?.name || user.role;

  res.status(200).json({
    success: true,
    data: {
      userId: user._id,
      email: user.email,
      role: roleName,
      permissions
    }
  });
};

/**
 * Controller: Get platform roles and permission catalog
 * GET /api/auth/roles
 */
export const getSystemRoles = (req, res) => {
  res.status(200).json({
    success: true,
    data: {
      roles: Object.values(ROLE_DEFINITIONS)
    }
  });
};

/**
 * Controller: Controlled initial Fleet Manager provisioning
 * POST /api/auth/provision-admin
 */
export const provisionAdmin = async (req, res, next) => {
  try {
    const { name, email, password, adminSecretKey } = req.body;
    const secret = adminSecretKey || req.headers['x-admin-secret'];

    const result = await provisionFleetManager({
      name,
      email,
      password,
      adminSecretKey: secret
    });

    res.status(result.action === 'created' ? 201 : 200).json({
      success: true,
      message: `Fleet Manager account successfully ${result.action}.`,
      data: result.user
    });
  } catch (error) {
    if (error.code === 'PROVISIONING_FORBIDDEN' || error.code === 'PROVISIONING_DISABLED') {
      return res.status(403).json({
        success: false,
        error: {
          code: error.code,
          message: error.message
        }
      });
    }

    if (error.code === 'ALREADY_PROVISIONED' || error.code === 'EMAIL_ALREADY_EXISTS') {
      return res.status(409).json({
        success: false,
        error: {
          code: error.code,
          message: error.message
        }
      });
    }

    if (error.code === 'VALIDATION_ERROR') {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: error.message
        }
      });
    }

    next(error);
  }
};

/**
 * Demonstration Controller: Fleet Manager only access
 * GET /api/auth/manager-only
 */
export const getManagerOverview = (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Authorized: Fleet Manager executive access confirmed.',
    data: {
      authenticatedUser: req.user.email,
      role: req.user.role?.name || req.user.role,
      accessLevel: 'full_management'
    }
  });
};

/**
 * Demonstration Controller: Dispatcher permission access
 * GET /api/auth/dispatcher-access
 */
export const getDispatcherDashboard = (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Authorized: Dispatcher operation privileges confirmed.',
    data: {
      authenticatedUser: req.user.email,
      role: req.user.role?.name || req.user.role,
      requiredPermission: 'trips:dispatch'
    }
  });
};

