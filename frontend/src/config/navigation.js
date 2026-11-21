import {
  Layers,
  Truck,
  Users,
  Navigation,
  Wrench,
  Fuel,
  Receipt,
  BarChart3
} from 'lucide-react';
import { hasAllPermissions, hasAnyPermission } from '../utils/permissions.js';

/**
 * Centralized navigation configuration for TransitOps.
 * Uses exact backend permission identifiers from backend/src/config/roles.js.
 * Only items with `implemented: true` and satisfied permissions render in UI.
 */
export const NAV_ITEMS = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    path: '/',
    icon: Layers,
    requiredPermissions: ['dashboard:read'],
    exactMatch: true,
    implemented: true
  },
  {
    id: 'vehicles',
    label: 'Vehicles',
    path: '/vehicles',
    icon: Truck,
    anyPermissions: ['vehicles:read', 'vehicles:manage'],
    exactMatch: false,
    implemented: true
  },
  {
    id: 'drivers',
    label: 'Drivers',
    path: '/drivers',
    icon: Users,
    anyPermissions: [
      'drivers:read',
      'drivers:manage',
      'drivers:safety:read',
      'drivers:compliance:read'
    ],
    exactMatch: false,
    implemented: true
  },
  {
    id: 'dispatches',
    label: 'Dispatches',
    path: '/dispatches',
    icon: Navigation,
    anyPermissions: ['trips:read', 'trips:manage'],
    exactMatch: false,
    implemented: true
  },
  {
    id: 'maintenance',
    label: 'Maintenance',
    path: '/maintenance',
    icon: Wrench,
    anyPermissions: ['maintenance:read', 'maintenance:manage'],
    exactMatch: false,
    implemented: true
  },
  {
    id: 'fuel',
    label: 'Fuel',
    path: '/fuel',
    icon: Fuel,
    anyPermissions: ['fuel:read', 'fuel:manage', 'finance:read'],
    exactMatch: false,
    implemented: true
  },
  {
    id: 'expenses',
    label: 'Expenses',
    path: '/expenses',
    icon: Receipt,
    anyPermissions: ['expenses:read', 'expenses:manage', 'finance:read'],
    exactMatch: false,
    implemented: true
  },
  {
    id: 'analytics',
    label: 'Analytics',
    path: '/analytics',
    icon: BarChart3,
    anyPermissions: ['reports:read', 'finance:read'],
    exactMatch: false,
    implemented: false
  }
];

/**
 * Determine whether a navigation item matches the current route pathname.
 * @param {Object} item
 * @param {string} pathname
 * @returns {boolean}
 */
export const isNavItemActive = (item, pathname) => {
  if (!item || !pathname) {
    return false;
  }
  if (item.exactMatch || item.path === '/') {
    return pathname === item.path;
  }
  return pathname === item.path || pathname.startsWith(`${item.path}/`);
};

/**
 * Filter navigation items by implementation readiness and backend-verified permissions.
 * Never returns operational links while initializing or when unauthenticated.
 * @param {Object} params
 * @param {boolean} params.isAuthenticated
 * @param {boolean} params.isInitializing
 * @param {string[]} params.permissions
 * @returns {Array}
 */
export const getAuthorizedNavItems = ({
  isAuthenticated,
  isInitializing,
  permissions
}) => {
  if (isInitializing || !isAuthenticated || !Array.isArray(permissions)) {
    return [];
  }

  return NAV_ITEMS.filter((item) => {
    if (!item.implemented) {
      return false;
    }

    if (Array.isArray(item.requiredPermissions) && item.requiredPermissions.length > 0) {
      if (!hasAllPermissions(permissions, item.requiredPermissions)) {
        return false;
      }
    }

    if (Array.isArray(item.anyPermissions) && item.anyPermissions.length > 0) {
      if (!hasAnyPermission(permissions, item.anyPermissions)) {
        return false;
      }
    }

    return true;
  });
};
