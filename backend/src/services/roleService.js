import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import Role from '../models/Role.js';
import User from '../models/User.js';
import { ROLE_DEFINITIONS, ROLES } from '../config/roles.js';
import { logger } from '../utils/logger.js';

/**
 * Constant-time string comparison to avoid timing side-channels on secret verification.
 */
const safeSecretEquals = (provided, expected) => {
  if (typeof provided !== 'string' || typeof expected !== 'string') {
    return false;
  }
  const providedBuf = Buffer.from(provided, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
};

/**
 * Idempotent Role Initializer
 * Ensures the four predefined platform roles exist in the database with their configured permissions.
 * Does NOT overwrite or alter existing roles or permissions already created.
 */
export const initializeRoles = async () => {
  try {
    const roleEntries = Object.values(ROLE_DEFINITIONS);

    for (const def of roleEntries) {
      const existing = await Role.findOne({ name: def.name });

      if (!existing) {
        await Role.create({
          name: def.name,
          description: def.description,
          permissions: def.permissions
        });
        logger.info(`RBAC: Initialized predefined role [${def.name}]`);
      } else {
        const existingSet = new Set(existing.permissions || []);
        const missingPermissions = def.permissions.filter((perm) => !existingSet.has(perm));

        if (missingPermissions.length > 0) {
          await Role.updateOne(
            { _id: existing._id },
            { $addToSet: { permissions: { $each: missingPermissions } } }
          );
          logger.info(
            `RBAC: Added missing permission(s) [${missingPermissions.join(', ')}] to role [${def.name}]`
          );
        }
      }
    }

    return true;
  } catch (error) {
    logger.error('RBAC: Error during role initialization:', error.message);
    return false;
  }
};

/**
 * Controlled Administrative Provisioning for Initial Fleet Manager.
 * Permits creating only the initial fleet_manager account using ADMIN_PROVISION_SECRET.
 * Rejects repeated invocations once a fleet_manager account already exists.
 *
 * @param {Object} params
 * @param {string} params.name - Administrator's full name
 * @param {string} params.email - Administrator's email address
 * @param {string} params.password - Secure administrator password (min 8 chars)
 * @param {string} params.adminSecretKey - Matches ADMIN_PROVISION_SECRET in .env
 */
export const provisionFleetManager = async ({ name, email, password, adminSecretKey }) => {
  const configuredSecret = process.env.ADMIN_PROVISION_SECRET?.trim();

  if (!configuredSecret) {
    const err = new Error('ADMIN_PROVISION_SECRET is not configured on the server. Administrative provisioning is disabled.');
    err.code = 'PROVISIONING_DISABLED';
    throw err;
  }

  if (!safeSecretEquals(adminSecretKey, configuredSecret)) {
    const err = new Error('Invalid administrative secret key.');
    err.code = 'PROVISIONING_FORBIDDEN';
    throw err;
  }

  if (!name || typeof name !== 'string' || !name.trim() || !email || typeof email !== 'string' || !email.trim() || !password || typeof password !== 'string') {
    const err = new Error('Name, email, and password are required for provisioning.');
    err.code = 'VALIDATION_ERROR';
    throw err;
  }

  if (password.length < 8) {
    const err = new Error('Administrator password must be at least 8 characters.');
    err.code = 'VALIDATION_ERROR';
    throw err;
  }

  const normalizedEmail = email.toLowerCase().trim();

  // Find or initialize fleet_manager role
  let fleetManagerRole = await Role.findOne({ name: ROLES.FLEET_MANAGER });
  if (!fleetManagerRole) {
    const def = ROLE_DEFINITIONS[ROLES.FLEET_MANAGER];
    fleetManagerRole = await Role.create({
      name: def.name,
      description: def.description,
      permissions: def.permissions
    });
  }

  // Prevent repeated provisioning of privileged Fleet Manager accounts
  const existingAdminCount = await User.countDocuments({ role: fleetManagerRole._id });
  if (existingAdminCount > 0) {
    const err = new Error('Initial Fleet Manager has already been provisioned. Repeated administrative provisioning is disabled.');
    err.code = 'ALREADY_PROVISIONED';
    throw err;
  }

  // Reject if email is already registered under another role
  const existingUser = await User.findOne({ email: normalizedEmail });
  if (existingUser) {
    const err = new Error('An account with this email address already exists.');
    err.code = 'EMAIL_ALREADY_EXISTS';
    throw err;
  }

  // Create initial Fleet Manager user
  const passwordHash = await bcrypt.hash(password, 10);
  const newUser = await User.create({
    name: name.trim(),
    email: normalizedEmail,
    passwordHash,
    role: fleetManagerRole._id,
    isActive: true
  });

  return {
    action: 'created',
    user: {
      id: newUser._id,
      name: newUser.name,
      email: newUser.email,
      role: ROLES.FLEET_MANAGER
    }
  };
};
