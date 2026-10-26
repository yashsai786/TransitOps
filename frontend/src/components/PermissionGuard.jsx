import { useAuth } from '../hooks/useAuth.js';

/**
 * Reusable permission-based UI visibility guard.
 * Controls client-side UI rendering only; backend endpoints enforce actual authorization.
 *
 * @param {Object} props
 * @param {string} [props.permission] - Single required permission identifier
 * @param {string | string[]} [props.requiredPermissions] - Permission(s) required (all by default, or any if requireAll=false)
 * @param {string | string[]} [props.anyPermissions] - At least one of these permissions must be present
 * @param {string | string[]} [props.requiredRoles] - Allowed role identifier(s)
 * @param {boolean} [props.requireAll=true] - Require all permissions in requiredPermissions when true
 * @param {React.ReactNode} [props.fallback=null] - Optional content to render when unauthorized
 * @param {React.ReactNode} props.children
 */
export const PermissionGuard = ({
  permission,
  requiredPermissions,
  anyPermissions,
  requiredRoles,
  requireAll = true,
  fallback = null,
  children
}) => {
  const {
    isAuthenticated,
    isInitializing,
    permissions,
    hasPermission,
    hasAllPermissions,
    hasAnyPermission,
    hasRole
  } = useAuth();

  if (isInitializing || !isAuthenticated) {
    return fallback;
  }

  const hasSinglePermission = typeof permission === 'string' && permission.trim().length > 0;
  const hasRequiredPermissions = Boolean(
    (typeof requiredPermissions === 'string' && requiredPermissions.trim()) ||
    (Array.isArray(requiredPermissions) && requiredPermissions.length > 0)
  );
  const hasAnyCriteria = Boolean(
    (typeof anyPermissions === 'string' && anyPermissions.trim()) ||
    (Array.isArray(anyPermissions) && anyPermissions.length > 0)
  );
  const hasRoleCriteria = Boolean(
    (typeof requiredRoles === 'string' && requiredRoles.trim()) ||
    (Array.isArray(requiredRoles) && requiredRoles.length > 0)
  );

  // Fail closed when no valid guard criteria are provided
  if (!hasSinglePermission && !hasRequiredPermissions && !hasAnyCriteria && !hasRoleCriteria) {
    return fallback;
  }

  let isAuthorized = true;

  if (hasSinglePermission) {
    isAuthorized = hasPermission(permission);
  }

  if (isAuthorized && hasRequiredPermissions) {
    if (!Array.isArray(permissions) || permissions.length === 0) {
      isAuthorized = false;
    } else {
      isAuthorized = requireAll
        ? hasAllPermissions(requiredPermissions)
        : hasAnyPermission(requiredPermissions);
    }
  }

  if (isAuthorized && hasAnyCriteria) {
    if (!Array.isArray(permissions) || permissions.length === 0) {
      isAuthorized = false;
    } else {
      isAuthorized = hasAnyPermission(anyPermissions);
    }
  }

  if (isAuthorized && hasRoleCriteria) {
    isAuthorized = hasRole(requiredRoles);
  }

  return isAuthorized ? children : fallback;
};
