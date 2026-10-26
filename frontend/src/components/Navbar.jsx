import { useState, useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Truck,
  Menu,
  X,
  Bell,
  Search,
  User,
  LogOut,
  LogIn
} from 'lucide-react';
import { useHealth } from '../hooks/useHealth.js';
import { useAuth } from '../hooks/useAuth.js';
import { getAuthorizedNavItems, isNavItemActive } from '../config/navigation.js';
import { getAuthorizedLandingPath } from '../utils/permissions.js';

const formatRoleLabel = (role) => {
  if (!role || typeof role !== 'string') {
    return 'Operations';
  }
  return role
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
};

export const Navbar = () => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();
  const { data, error } = useHealth();
  const {
    user,
    permissions,
    isAuthenticated,
    isInitializing,
    isLoading,
    logout
  } = useAuth();

  const authorizedNavItems = useMemo(
    () =>
      getAuthorizedNavItems({
        isAuthenticated,
        isInitializing,
        permissions
      }),
    [isAuthenticated, isInitializing, permissions]
  );

  const brandDestination = isAuthenticated
    ? getAuthorizedLandingPath(permissions)
    : '/login';

  // Subtle system status dot (green when operational, amber when offline)
  const isOperational = !error && data?.database?.connected;

  const handleLogout = async () => {
    setMobileMenuOpen(false);
    await logout();
  };

  return (
    <header className="sticky top-0 z-50 bg-slate-950/95 backdrop-blur-md border-b border-slate-800/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-4">
          {/* 1. Brand Logo */}
          <div className="flex items-center gap-3 shrink-0">
            <Link to={brandDestination} className="flex items-center gap-2.5 group">
              <div className="w-9 h-9 rounded-lg bg-sky-600 flex items-center justify-center text-white shadow-md shadow-sky-600/20 group-hover:bg-sky-500 transition-colors">
                <Truck className="w-5 h-5" />
              </div>
              <div className="flex flex-col">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-base text-white tracking-tight">TransitOps</span>
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isOperational ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                    title={isOperational ? 'Services Online' : 'Connecting'}
                  />
                </div>
                <span className="text-[11px] text-slate-400 font-medium tracking-tight">Fleet Operations</span>
              </div>
            </Link>
          </div>

          {/* 2. Capsule-Style Navigation Items (Desktop) */}
          {isInitializing ? (
            <div
              aria-label="Loading navigation"
              className="hidden lg:flex items-center gap-1.5 bg-slate-900/90 border border-slate-800 p-1 rounded-full"
            >
              <div className="w-24 h-7 rounded-full bg-slate-800 animate-pulse" />
              <div className="w-20 h-7 rounded-full bg-slate-800/70 animate-pulse" />
            </div>
          ) : (
            authorizedNavItems.length > 0 && (
              <nav
                aria-label="Primary navigation"
                className="hidden lg:flex items-center bg-slate-900/90 border border-slate-800 p-1 rounded-full shadow-inner"
              >
                {authorizedNavItems.map((item) => {
                  const Icon = item.icon;
                  const active = isNavItemActive(item, location.pathname);
                  return (
                    <Link
                      key={item.id}
                      to={item.path}
                      aria-current={active ? 'page' : undefined}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium transition-all duration-150 ${
                        active
                          ? 'bg-sky-500/15 text-sky-400 border border-sky-500/30 shadow-sm'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>
            )
          )}

          {/* 3. Utility Actions & Profile */}
          <div className="hidden sm:flex items-center gap-3 shrink-0">
            {isAuthenticated && (
              <>
                {/* Quick Search */}
                <button
                  type="button"
                  className="flex items-center gap-2 text-xs text-slate-400 bg-slate-900 hover:bg-slate-850 hover:text-slate-200 border border-slate-800 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5 text-slate-400" />
                  <span>Search fleet, trips...</span>
                  <kbd className="text-[10px] bg-slate-800 text-slate-400 px-1.5 py-0.5 rounded border border-slate-700">⌘K</kbd>
                </button>

                {/* Notifications */}
                <button
                  type="button"
                  aria-label="View notifications"
                  className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-900 border border-transparent hover:border-slate-800 transition-colors relative"
                >
                  <Bell className="w-4 h-4" />
                  <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 bg-sky-400 rounded-full" />
                </button>

                <div className="h-4 w-px bg-slate-800" />
              </>
            )}

            {/* Authenticated User Profile & Logout */}
            {isInitializing ? (
              <div className="flex items-center gap-2 pl-1" aria-label="Checking session">
                <div className="w-8 h-8 rounded-full bg-slate-800 animate-pulse border border-slate-700" />
                <div className="hidden xl:flex flex-col gap-1">
                  <div className="w-20 h-2.5 rounded bg-slate-800 animate-pulse" />
                  <div className="w-14 h-2 rounded bg-slate-800 animate-pulse" />
                </div>
              </div>
            ) : isAuthenticated && user ? (
              <div className="flex items-center gap-2.5 pl-1">
                <div className="w-8 h-8 rounded-full bg-sky-600/20 border border-sky-500/30 flex items-center justify-center text-sky-300 text-xs font-semibold">
                  {user.name ? user.name.charAt(0).toUpperCase() : <User className="w-4 h-4" />}
                </div>
                <div className="hidden xl:flex flex-col text-left">
                  <span className="text-xs font-semibold text-slate-200 leading-none">
                    {user.name}
                  </span>
                  <span className="text-[10px] text-slate-400 mt-0.5">
                    {formatRoleLabel(user.role)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={isLoading}
                  title="Sign out"
                  aria-label="Sign out"
                  className="ml-1 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white bg-slate-900 hover:bg-slate-800 border border-slate-800 transition-colors disabled:opacity-50"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">Logout</span>
                </button>
              </div>
            ) : (
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-sky-600 hover:bg-sky-500 text-white transition-colors"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign In</span>
              </Link>
            )}
          </div>

          {/* Mobile Menu Button */}
          <div className="flex lg:hidden items-center">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-900 border border-slate-800"
              aria-label="Toggle navigation"
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Capsule Navigation */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-slate-800 bg-slate-950 px-4 pt-3 pb-5 space-y-1">
          {isInitializing ? (
            <div className="space-y-2 py-2" aria-label="Loading navigation">
              <div className="h-9 rounded-lg bg-slate-900 animate-pulse" />
            </div>
          ) : (
            authorizedNavItems.length > 0 && (
              <nav aria-label="Mobile navigation" className="space-y-1">
                {authorizedNavItems.map((item) => {
                  const Icon = item.icon;
                  const active = isNavItemActive(item, location.pathname);
                  return (
                    <Link
                      key={item.id}
                      to={item.path}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => setMobileMenuOpen(false)}
                      className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium ${
                        active
                          ? 'bg-sky-500/10 text-sky-400 border border-sky-500/20'
                          : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>
            )
          )}

          {!isInitializing && (
            <div className="pt-3 mt-3 border-t border-slate-800 flex items-center justify-between px-1">
              {isAuthenticated && user ? (
                <>
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-full bg-sky-600/20 border border-sky-500/30 flex items-center justify-center text-sky-300 text-xs font-semibold">
                      {user.name ? user.name.charAt(0).toUpperCase() : <User className="w-4 h-4" />}
                    </div>
                    <div className="flex flex-col">
                      <span className="text-xs font-semibold text-slate-200">{user.name}</span>
                      <span className="text-[11px] text-slate-400">{formatRoleLabel(user.role)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleLogout}
                    disabled={isLoading}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-200 bg-slate-900 hover:bg-slate-800 border border-slate-800 disabled:opacity-50"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Logout</span>
                  </button>
                </>
              ) : (
                <Link
                  to="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium bg-sky-600 hover:bg-sky-500 text-white"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign In</span>
                </Link>
              )}
            </div>
          )}
        </div>
      )}
    </header>
  );
};
