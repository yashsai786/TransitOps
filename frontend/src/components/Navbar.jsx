import { useState, useEffect, useMemo, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Truck,
  Menu,
  X,
  Bell,
  Search,
  User,
  LogOut,
  LogIn,
  ChevronDown,
  ShieldCheck
} from 'lucide-react';
import { useHealth } from '../hooks/useHealth.js';
import { useAuth } from '../hooks/useAuth.js';
import { getAuthorizedNavItems, isNavItemActive } from '../config/navigation.js';
import { getAuthorizedLandingPath, getUserRole } from '../utils/permissions.js';

const ROLE_LABELS = {
  fleet_manager: 'Fleet Manager',
  dispatcher: 'Dispatcher',
  safety_officer: 'Safety Officer',
  financial_analyst: 'Financial Analyst'
};

const formatRoleLabel = (role) => {
  const normalized = typeof role === 'string'
    ? role.trim().toLowerCase()
    : getUserRole({ role }) || '';

  if (!normalized) {
    return 'Operations';
  }
  if (ROLE_LABELS[normalized]) {
    return ROLE_LABELS[normalized];
  }
  return normalized
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
};

const getUserInitials = (name, email) => {
  if (typeof name === 'string' && name.trim().length > 0) {
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    }
    return parts[0].slice(0, 2).toUpperCase();
  }
  if (typeof email === 'string' && email.trim().length > 0) {
    return email.trim().charAt(0).toUpperCase();
  }
  return null;
};

export const Navbar = () => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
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

  const profileDropdownRef = useRef(null);
  const profileTriggerRef = useRef(null);

  const authorizedNavItems = useMemo(
    () =>
      getAuthorizedNavItems({
        isAuthenticated,
        isInitializing,
        permissions
      }),
    [isAuthenticated, isInitializing, permissions]
  );

  // Close menus on route navigation
  useEffect(() => {
    setProfileMenuOpen(false);
    setMobileMenuOpen(false);
  }, [location.pathname]);

  // Dismiss profile dropdown on outside click or Escape key
  useEffect(() => {
    if (!profileMenuOpen) {
      return undefined;
    }

    const handlePointerDown = (event) => {
      if (profileDropdownRef.current && !profileDropdownRef.current.contains(event.target)) {
        setProfileMenuOpen(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setProfileMenuOpen(false);
        profileTriggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [profileMenuOpen]);

  const brandDestination = isAuthenticated
    ? getAuthorizedLandingPath(permissions)
    : '/login';

  // Subtle system status dot (green when operational, amber when offline)
  const isOperational = !error && data?.database?.connected;

  const userInitials = getUserInitials(user?.name, user?.email);
  const userRoleLabel = formatRoleLabel(user?.role);

  const handleLogout = async () => {
    setProfileMenuOpen(false);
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

          {/* 3. Utility Actions & Profile Dropdown */}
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

            {/* Authenticated User Profile Dropdown */}
            {isInitializing ? (
              <div className="flex items-center gap-2 pl-1" aria-label="Checking session">
                <div className="w-8 h-8 rounded-full bg-slate-800 animate-pulse border border-slate-700" />
                <div className="hidden xl:flex flex-col gap-1">
                  <div className="w-20 h-2.5 rounded bg-slate-800 animate-pulse" />
                  <div className="w-14 h-2 rounded bg-slate-800 animate-pulse" />
                </div>
              </div>
            ) : isAuthenticated && user ? (
              <div className="relative" ref={profileDropdownRef}>
                <button
                  ref={profileTriggerRef}
                  type="button"
                  onClick={() => setProfileMenuOpen((prev) => !prev)}
                  aria-haspopup="menu"
                  aria-expanded={profileMenuOpen}
                  aria-controls="user-profile-menu"
                  className="flex items-center gap-2.5 px-2 py-1 rounded-xl hover:bg-slate-900 border border-transparent hover:border-slate-800 transition-colors focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                >
                  <div className="w-8 h-8 rounded-full bg-sky-600/20 border border-sky-500/30 flex items-center justify-center text-sky-300 text-xs font-semibold shrink-0">
                    {userInitials || <User className="w-4 h-4" />}
                  </div>
                  <div className="hidden xl:flex flex-col text-left">
                    <span className="text-xs font-semibold text-slate-200 leading-none">
                      {user.name}
                    </span>
                    <span className="text-[10px] text-slate-400 mt-1 leading-none">
                      {userRoleLabel}
                    </span>
                  </div>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${
                      profileMenuOpen ? 'rotate-180 text-slate-200' : ''
                    }`}
                  />
                </button>

                {profileMenuOpen && (
                  <div
                    id="user-profile-menu"
                    role="menu"
                    aria-label="Account menu"
                    className="absolute right-0 mt-2 w-64 rounded-xl bg-slate-900 border border-slate-800 shadow-2xl py-2 z-50"
                  >
                    {/* User Identity Summary */}
                    <div className="px-4 py-3 border-b border-slate-800/80 space-y-2">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full bg-sky-600/20 border border-sky-500/30 flex items-center justify-center text-sky-300 text-xs font-semibold shrink-0">
                          {userInitials || <User className="w-4 h-4" />}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-white truncate">
                            {user.name}
                          </p>
                          {user.email && (
                            <p className="text-[11px] text-slate-400 truncate mt-0.5">
                              {user.email}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-sky-500/10 border border-sky-500/25 text-sky-300 text-[10px] font-medium">
                        <ShieldCheck className="w-3 h-3" />
                        <span>{userRoleLabel}</span>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="pt-1.5 px-1.5">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={handleLogout}
                        disabled={isLoading}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-rose-300 hover:text-rose-200 hover:bg-rose-500/10 transition-colors focus:outline-none focus:bg-rose-500/10 disabled:opacity-50"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>{isLoading ? 'Signing out...' : 'Sign out'}</span>
                      </button>
                    </div>
                  </div>
                )}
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
            <div className="pt-3 mt-3 border-t border-slate-800 flex items-center justify-between gap-3 px-1">
              {isAuthenticated && user ? (
                <>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-sky-600/20 border border-sky-500/30 flex items-center justify-center text-sky-300 text-xs font-semibold shrink-0">
                      {userInitials || <User className="w-4 h-4" />}
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="text-xs font-semibold text-slate-200 truncate">{user.name}</span>
                      {user.email && (
                        <span className="text-[11px] text-slate-400 truncate">{user.email}</span>
                      )}
                      <span className="text-[10px] text-sky-400 font-medium">{userRoleLabel}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleLogout}
                    disabled={isLoading}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-rose-300 bg-slate-900 hover:bg-rose-500/10 border border-slate-800 disabled:opacity-50 shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign out</span>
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
