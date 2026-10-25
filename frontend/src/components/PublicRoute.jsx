import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Loader2, Truck } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.js';
import { getAuthorizedLandingPath } from '../utils/permissions.js';

/**
 * Public-only route guard for /login and /register.
 * Redirects already-authenticated users to an authorized landing page
 * while preventing redirect loops and unauthorized dashboard redirects.
 */
export const PublicRoute = ({ children }) => {
  const location = useLocation();
  const { isAuthenticated, isInitializing, permissions, hasPermission } = useAuth();

  if (isInitializing) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="min-h-screen bg-slate-950 text-slate-200 flex flex-col items-center justify-center px-4"
      >
        <div className="flex flex-col items-center space-y-4">
          <div className="w-11 h-11 rounded-xl bg-sky-600/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
            <Truck className="w-6 h-6" />
          </div>
          <div className="flex items-center gap-2.5 text-sm font-medium text-slate-300">
            <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
            <span>Loading TransitOps...</span>
          </div>
        </div>
      </div>
    );
  }

  if (isAuthenticated) {
    const defaultLanding = getAuthorizedLandingPath(permissions);
    const fromLocation = location.state?.from;
    const requestedPath =
      fromLocation?.pathname &&
      fromLocation.pathname !== '/login' &&
      fromLocation.pathname !== '/register' &&
      fromLocation.pathname !== '/access-denied'
        ? `${fromLocation.pathname}${fromLocation.search || ''}${fromLocation.hash || ''}`
        : null;

    // Never redirect to the dashboard if the user lacks dashboard:read permission
    const targetPath =
      requestedPath && (requestedPath !== '/' || hasPermission('dashboard:read'))
        ? requestedPath
        : defaultLanding;

    return <Navigate to={targetPath} replace />;
  }

  return children ? children : <Outlet />;
};
