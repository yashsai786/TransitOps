import { Navigate, Outlet, useLocation, Link } from 'react-router-dom';
import { Loader2, WifiOff, RefreshCw, Truck } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.js';
import { getStoredToken } from '../services/api.js';

export const ProtectedRoute = ({ children }) => {
  const location = useLocation();
  const { isAuthenticated, isInitializing, isLoading, error, refreshUser } = useAuth();

  // Do not expose protected content before session restoration completes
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
            <span>Verifying session...</span>
          </div>
        </div>
      </div>
    );
  }

  // Handle temporary backend unavailability separately from invalid/expired credentials
  const hasStoredSession = Boolean(getStoredToken());
  const isTransientRestoreFailure =
    !isAuthenticated &&
    hasStoredSession &&
    (error?.code === 'SESSION_RESTORE_UNAVAILABLE' || error?.isNetworkError);

  if (isTransientRestoreFailure) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 p-6 sm:p-8 text-center space-y-5 shadow-2xl">
          <div className="mx-auto w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center">
            <WifiOff className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h1 className="text-lg font-semibold text-white">
              Unable to Verify Session
            </h1>
            <p className="text-xs text-slate-400 leading-relaxed">
              The TransitOps authentication service is temporarily unreachable. Your session was not cleared; retry verification once connectivity is restored.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => refreshUser().catch(() => {})}
              disabled={isLoading}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>{isLoading ? 'Retrying...' : 'Retry Verification'}</span>
            </button>
            <Link
              to="/login"
              state={{ from: location }}
              className="w-full sm:w-auto inline-flex items-center justify-center px-4 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
            >
              Sign In Manually
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children ? children : <Outlet />;
};
