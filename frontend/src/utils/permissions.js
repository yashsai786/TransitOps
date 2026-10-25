/**
 * Reusable permission and role evaluation utilities.
 * Evaluates strictly against backend-verified user roles and permissions.
 */

const normalizeList = (value) => {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed ? [trimmed] : [];
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
};

/**
 * Extract normalized role identifier from an authenticated user object.
 * @param {Object | null} user
 * @returns {string | null}
 */
export const getUserRole = (user) => {
  if (!user || !user.role) {
    return null;
  }
  if (typeof user.role === 'string') {
    const normalized = user.role.trim().toLowerCase();
    return normalized || null;
  }
  if (typeof user.role === 'object' && typeof user.role.name === 'string') {
    const normalized = user.role.name.trim().toLowerCase();
    return normalized || null;
  }
  return null;
};

/**
 * Check whether the user holds a specific permission.
 * Denies access when permissions or target permission are missing/invalid.
 * @param {string[]} userPermissions
 * @param {string} requiredPermission
 * @returns {boolean}
 */
export const hasPermission = (userPermissions, requiredPermission) => {
  if (!Array.isArray(userPermissions) || userPermissions.length === 0) {
    return false;
  }
  if (typeof requiredPermission !== 'string' || !requiredPermission.trim()) {
    return false;
  }
  return userPermissions.includes(requiredPermission.trim());
};

/**
 * Check whether the user holds at least one of the specified permissions.
 * @param {string[]} userPermissions
 * @param {string | string[]} candidatePermissions
 * @returns {boolean}
 */
export const hasAnyPermission = (userPermissions, candidatePermissions) => {
  if (!Array.isArray(userPermissions) || userPermissions.length === 0) {
    return false;
  }
  const required = normalizeList(candidatePermissions);
  if (required.length === 0) {
    return false;
  }
  return required.some((perm) => userPermissions.includes(perm));
};

/**
 * Check whether the user holds all specified permissions.
 * @param {string[]} userPermissions
 * @param {string | string[]} requiredPermissions
 * @returns {boolean}
 */
export const hasAllPermissions = (userPermissions, requiredPermissions) => {
  if (!Array.isArray(userPermissions) || userPermissions.length === 0) {
    return false;
  }
  const required = normalizeList(requiredPermissions);
  if (required.length === 0) {
    return false;
  }
  return required.every((perm) => userPermissions.includes(perm));
};

/**
 * Check whether the authenticated user matches one of the allowed role identifiers.
 * @param {Object | null} user
 * @param {string | string[]} allowedRoles
 * @returns {boolean}
 */
export const hasRole = (user, allowedRoles) => {
  const currentRole = getUserRole(user);
  if (!currentRole) {
    return false;
  }
  const allowed = normalizeList(allowedRoles).map((r) => r.toLowerCase());
  if (allowed.length === 0) {
    return false;
  }
  return allowed.includes(currentRole);
};

/**
 * Resolve a safe authorized landing path for an authenticated user.
 * @param {string[]} userPermissions
 * @returns {string}
 */
export const getAuthorizedLandingPath = (userPermissions) => {
  return hasPermission(userPermissions, 'dashboard:read') ? '/' : '/access-denied';
};
