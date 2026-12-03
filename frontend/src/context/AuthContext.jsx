import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { AuthContext } from './authContextDef.js';
import authService from '../services/authService.js';
import {
  setAuthToken,
  clearAuthToken,
  getStoredToken,
  saveStoredToken,
  removeStoredToken,
  registerAuthHandlers
} from '../services/api.js';

/**
 * Centralized authentication state provider.
 * Handles JWT persistence (localStorage), startup session restoration,
 * Axios 401/403 lifecycle integration, RBAC permissions, and logout.
 */
export const AuthProvider = ({ children }) => {
  const navigate = useNavigate();
  const location = useLocation();

  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [permissions, setPermissions] = useState([]);
  const [isInitializing, setIsInitializing] = useState(() => Boolean(getStoredToken()));
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [permissionError, setPermissionError] = useState(null);

  const pathnameRef = useRef(location.pathname);
  const handlingUnauthorizedRef = useRef(false);

  useEffect(() => {
    pathnameRef.current = location.pathname;
  }, [location.pathname]);

  const resetAuthState = useCallback(({ preserveStoredToken = false } = {}) => {
    clearAuthToken();
    if (!preserveStoredToken) {
      removeStoredToken();
    }
    setUser(null);
    setToken(null);
    setPermissions([]);
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const clearPermissionError = useCallback(() => {
    setPermissionError(null);
  }, []);

  // Register centralized 401/403 handlers on the shared Axios client
  useEffect(() => {
    const unregister = registerAuthHandlers({
      onUnauthorized: (errDetails) => {
        if (handlingUnauthorizedRef.current) {
          return;
        }
        handlingUnauthorizedRef.current = true;

        resetAuthState({ preserveStoredToken: false });
        setPermissionError(null);

        const isDeactivated = errDetails?.code === 'ACCOUNT_DEACTIVATED';
        setError({
          message: isDeactivated
            ? 'Your account has been deactivated. Please contact your fleet administrator.'
            : 'Your session has expired. Please sign in again.',
          status: errDetails?.status || 401,
          code: isDeactivated ? 'ACCOUNT_DEACTIVATED' : 'SESSION_EXPIRED',
          isNetworkError: false
        });

        const currentPath = pathnameRef.current;
        if (currentPath !== '/login' && currentPath !== '/register') {
          navigate('/login', { replace: true });
        }

        queueMicrotask(() => {
          handlingUnauthorizedRef.current = false;
        });
      },
      onForbidden: (errDetails) => {
        setPermissionError(
          errDetails?.message || 'You do not have permission to perform this action.'
        );
      }
    });

    return unregister;
  }, [navigate, resetAuthState]);

  // Synchronize logout across browser tabs when localStorage token is removed
  useEffect(() => {
    const handleStorageChange = (event) => {
      if (event.key === 'transitops_token' && !event.newValue) {
        resetAuthState({ preserveStoredToken: true });
        const currentPath = pathnameRef.current;
        if (currentPath !== '/login' && currentPath !== '/register') {
          navigate('/login', { replace: true });
        }
      }
    };

    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, [navigate, resetAuthState]);

  // Restore and validate persisted session on application mount
  useEffect(() => {
    let isCancelled = false;

    const restoreSession = async () => {
      const storedToken = getStoredToken();

      if (!storedToken) {
        if (!isCancelled) {
          setIsInitializing(false);
        }
        return;
      }

      setAuthToken(storedToken);

      try {
        const [currentUser, permissionData] = await Promise.all([
          authService.getCurrentUser(),
          authService.getPermissions()
        ]);

        if (!currentUser) {
          throw {
            message: 'Unable to validate authenticated user.',
            status: 401,
            code: 'USER_NOT_FOUND',
            isNetworkError: false
          };
        }

        if (isCancelled) {
          return;
        }

        const userPermissions = Array.isArray(permissionData?.permissions)
          ? permissionData.permissions
          : [];

        setUser(currentUser);
        setToken(storedToken);
        setPermissions(userPermissions);
        setError(null);
      } catch (err) {
        if (isCancelled) {
          return;
        }

        const isAuthRejection = err?.status === 401 || err?.status === 403;
        if (isAuthRejection) {
          resetAuthState({ preserveStoredToken: false });
        } else {
          // Keep stored JWT on transient network/server errors without claiming authenticated UI
          resetAuthState({ preserveStoredToken: true });
          setError({
            message: 'Unable to verify your session because the authentication service is temporarily unavailable.',
            status: err?.status || 0,
            code: 'SESSION_RESTORE_UNAVAILABLE',
            isNetworkError: true
          });
        }
      } finally {
        if (!isCancelled) {
          setIsInitializing(false);
        }
      }
    };

    restoreSession();

    return () => {
      isCancelled = true;
    };
  }, [resetAuthState]);

  const completeAuthentication = useCallback(async (authResult) => {
    const issuedToken = authResult?.token;
    const authenticatedUser = authResult?.user;

    if (!issuedToken || !authenticatedUser) {
      throw {
        message: 'Incomplete authentication response received from server.',
        status: 0,
        code: 'INVALID_AUTH_RESPONSE',
        isNetworkError: false
      };
    }

    setAuthToken(issuedToken);

    const permissionData = await authService.getPermissions();
    const userPermissions = Array.isArray(permissionData?.permissions)
      ? permissionData.permissions
      : [];

    saveStoredToken(issuedToken);
    setUser(authenticatedUser);
    setToken(issuedToken);
    setPermissions(userPermissions);
    setPermissionError(null);

    return {
      user: authenticatedUser,
      token: issuedToken,
      permissions: userPermissions
    };
  }, []);

  const login = useCallback(
    async (credentials) => {
      setIsLoading(true);
      setError(null);
      setPermissionError(null);

      try {
        const result = await authService.login(credentials);
        return await completeAuthentication(result);
      } catch (err) {
        resetAuthState({ preserveStoredToken: false });
        setError(err);
        throw err;
      } finally {
        setIsLoading(false);
      }
    },
    [completeAuthentication, resetAuthState]
  );

  const register = useCallback(
    async (userData) => {
      setIsLoading(true);
      setError(null);
      setPermissionError(null);

      try {
        const result = await authService.register(userData);
        return await completeAuthentication(result);
      } catch (err) {
        resetAuthState({ preserveStoredToken: false });
        setError(err);
        throw err;
      } finally {
        setIsLoading(false);
      }
    },
    [completeAuthentication, resetAuthState]
  );

  const logout = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    setPermissionError(null);

    try {
      await authService.logout();
    } catch {
      // Backend uses stateless JWT; local session teardown succeeds even if network fails
    } finally {
      resetAuthState({ preserveStoredToken: false });
      setIsLoading(false);
      navigate('/login', { replace: true });
    }
  }, [navigate, resetAuthState]);

  const refreshUser = useCallback(async () => {
    const activeToken = token || getStoredToken();
    if (!activeToken) {
      resetAuthState({ preserveStoredToken: false });
      return null;
    }

    setIsLoading(true);
    setError(null);

    try {
      setAuthToken(activeToken);
      const [currentUser, permissionData] = await Promise.all([
        authService.getCurrentUser(),
        authService.getPermissions()
      ]);

      if (!currentUser) {
        throw {
          message: 'Unable to retrieve authenticated user profile.',
          status: 401,
          code: 'USER_NOT_FOUND',
          isNetworkError: false
        };
      }

      const userPermissions = Array.isArray(permissionData?.permissions)
        ? permissionData.permissions
        : [];

      setUser(currentUser);
      setToken(activeToken);
      setPermissions(userPermissions);

      return {
        user: currentUser,
        permissions: userPermissions
      };
    } catch (err) {
      const isAuthRejection = err?.status === 401 || err?.status === 403;
      resetAuthState({ preserveStoredToken: !isAuthRejection });
      setError(err);
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, [token, resetAuthState]);

  const isAuthenticated = Boolean(user && token && !isInitializing);

  const value = useMemo(
    () => ({
      user,
      token,
      permissions,
      isAuthenticated,
      isInitializing,
      isLoading,
      error,
      permissionError,
      login,
      register,
      logout,
      refreshUser,
      clearError,
      clearPermissionError
    }),
    [
      user,
      token,
      permissions,
      isAuthenticated,
      isInitializing,
      isLoading,
      error,
      permissionError,
      login,
      register,
      logout,
      refreshUser,
      clearError,
      clearPermissionError
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
