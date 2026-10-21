import { useState, useCallback, useMemo } from 'react';
import { AuthContext } from './authContextDef.js';
import authService from '../services/authService.js';
import { setAuthToken, clearAuthToken } from '../services/api.js';

/**
 * Centralized authentication state provider.
 * Manages in-memory user identity, JWT token, RBAC permissions, loading, and error states.
 */
export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [permissions, setPermissions] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  const resetAuthState = useCallback(() => {
    clearAuthToken();
    setUser(null);
    setToken(null);
    setPermissions([]);
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const completeAuthentication = useCallback(
    async (authResult) => {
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

      setUser(authenticatedUser);
      setToken(issuedToken);
      setPermissions(userPermissions);

      return {
        user: authenticatedUser,
        token: issuedToken,
        permissions: userPermissions
      };
    },
    []
  );

  const login = useCallback(
    async (credentials) => {
      setIsLoading(true);
      setError(null);

      try {
        const result = await authService.login(credentials);
        return await completeAuthentication(result);
      } catch (err) {
        resetAuthState();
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

      try {
        const result = await authService.register(userData);
        return await completeAuthentication(result);
      } catch (err) {
        resetAuthState();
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

    try {
      await authService.logout();
    } catch (err) {
      setError(err);
    } finally {
      resetAuthState();
      setIsLoading(false);
    }
  }, [resetAuthState]);

  const refreshUser = useCallback(async () => {
    if (!token) {
      resetAuthState();
      return null;
    }

    setIsLoading(true);
    setError(null);

    try {
      setAuthToken(token);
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
      setPermissions(userPermissions);

      return {
        user: currentUser,
        permissions: userPermissions
      };
    } catch (err) {
      resetAuthState();
      setError(err);
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, [token, resetAuthState]);

  const isAuthenticated = Boolean(user && token);

  const value = useMemo(
    () => ({
      user,
      token,
      permissions,
      isAuthenticated,
      isLoading,
      error,
      login,
      register,
      logout,
      refreshUser,
      clearError
    }),
    [
      user,
      token,
      permissions,
      isAuthenticated,
      isLoading,
      error,
      login,
      register,
      logout,
      refreshUser,
      clearError
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
