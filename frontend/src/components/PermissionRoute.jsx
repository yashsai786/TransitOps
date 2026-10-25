import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.js';

/**
 * Route-level RBAC guard enforcing backend-verified permissions and/or roles.
 * Denies access (redirects to /access-denied) when permissions are missing or invalid.
 *
 * @param {Object} props
 * @param {string | string[]} [props.requiredPermissions] - Permission(s) required (all by default, or any if requireAll=false)
 * @param {string | string[]} [props.anyPermissions] - At least one of these permissions must be present
 * @param {string | string[]} [props.requiredRoles] - Allowed role identifier(s)
 * @param {boolean} [props.requireAll=true] - Whether all requiredPermissions must match
 * @param {string} [props.redirectTo='/access-denied'] - Redirect target when unauthorized
 * @param {React.ReactNode} [props.children]
 */
export const PermissionRoute = ({
  requiredPermissions,
  anyPermissions,
  requiredRoles,
  requireAll = true,
  redirectTo = '/access-denied',
  children
}) => {
  const location = useLocation();
  const {
    isAuthenticated,
    isInitializing,
    permissions,
    hasAllPermissions,
    hasAnyPermission,
    hasRole
  } = useAuth();

  if (isInitializing) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="min-h-[60vh] flex items-center justify-center"
      >
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
          <span>Checking access permissions...</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  const hasPermissionCriteria = Boolean(
    (typeof requiredPermissions === 'string' && requiredPermissions.trim()) ||
    (Array.isArray(requiredPermissions) && requiredPermissions.length > 0)
  );
  const hasAnyPermissionCriteria = Boolean(
    (typeof anyPermissions === 'string' && anyPermissions.trim()) ||
    (Array.isArray(anyPermissions) && anyPermissions.length > 0)
  );
  const hasRoleCriteria = Boolean(
    (typeof requiredRoles === 'string' && requiredRoles.trim()) ||
    (Array.isArray(requiredRoles) && requiredRoles.length > 0)
  );

  // Fail closed when no valid guard criteria or backend permissions exist
  if (!hasPermissionCriteria && !hasAnyPermissionCriteria && !hasRoleCriteria) {
    return <Navigate to={redirectTo} state={{ from: location }} replace />;
  }

  let authorized = true;

  if (hasPermissionCriteria) {
    if (!Array.isArray(permissions) || permissions.length === 0) {
      authorized = false;
    } else {
      authorized = requireAll
        ? hasAllPermissions(requiredPermissions)
        : hasAnyPermission(requiredPermissions);
    }
  }

  if (authorized && hasAnyPermissionCriteria) {
    if (!Array.isArray(permissions) || permissions.length === 0) {
      authorized = false;
    } else {
      authorized = hasAnyPermission(anyPermissions);
    }
  }

  if (authorized && hasRoleCriteria) {
    authorized = hasRole(requiredRoles);
  }

  if (!authorized) {
    return <Navigate to={redirectTo} state={{ from: location }} replace />;
  }

  return children ? children : <Outlet />;
};
