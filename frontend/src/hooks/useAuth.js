import { useContext, useCallback } from 'react';
import { AuthContext } from '../context/authContextDef.js';
import {
  hasPermission as checkPermission,
  hasAnyPermission as checkAnyPermission,
  hasAllPermissions as checkAllPermissions,
  hasRole as checkRole
} from '../utils/permissions.js';

/**
 * Custom hook to consume AuthContext along with RBAC permission helpers.
 */
export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }

  const { user, permissions } = context;

  const hasPermission = useCallback(
    (requiredPermission) => checkPermission(permissions, requiredPermission),
    [permissions]
  );

  const hasAnyPermission = useCallback(
    (candidatePermissions) => checkAnyPermission(permissions, candidatePermissions),
    [permissions]
  );

  const hasAllPermissions = useCallback(
    (requiredPermissions) => checkAllPermissions(permissions, requiredPermissions),
    [permissions]
  );

  const hasRole = useCallback(
    (allowedRoles) => checkRole(user, allowedRoles),
    [user]
  );

  return {
    ...context,
    hasPermission,
    hasAnyPermission,
    hasAllPermissions,
    hasRole
  };
};
