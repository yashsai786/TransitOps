import apiClient, { setAuthToken, clearAuthToken, removeStoredToken } from './api.js';

/**
 * Normalize unexpected client-side errors into the standard API error shape.
 * Errors originating from apiClient interceptors already follow this shape.
 * @param {any} error
 * @returns {{ message: string, status: number, code: string, isNetworkError: boolean }}
 */
const normalizeAuthError = (error) => {
  if (error && typeof error === 'object' && 'status' in error && 'code' in error) {
    return error;
  }

  return {
    message: error?.message || 'An unexpected authentication error occurred.',
    status: 0,
    code: 'AUTH_CLIENT_ERROR',
    isNetworkError: false
  };
};

/**
 * Authenticate an existing user and configure the Bearer token on the API client.
 * Integrates with POST /api/auth/login.
 * @param {{ email: string, password: string }} credentials
 * @returns {Promise<{ user: Object, token: string, message: string }>}
 */
export const login = async (credentials) => {
  try {
    const payload = {
      email: credentials?.email,
      password: credentials?.password
    };

    const response = await apiClient.post('/auth/login', payload);
    const { user, token } = response.data?.data || {};

    if (token) {
      setAuthToken(token);
    }

    return {
      user,
      token,
      message: response.data?.message || 'Authentication successful.'
    };
  } catch (error) {
    throw normalizeAuthError(error);
  }
};

/**
 * Register a new user account and configure the issued Bearer token.
 * Integrates with POST /api/auth/register.
 * @param {{ name: string, email: string, password: string }} userData
 * @returns {Promise<{ user: Object, token: string, message: string }>}
 */
export const register = async (userData) => {
  try {
    const payload = {
      name: userData?.name,
      email: userData?.email,
      password: userData?.password
    };

    const response = await apiClient.post('/auth/register', payload);
    const { user, token } = response.data?.data || {};

    if (token) {
      setAuthToken(token);
    }

    return {
      user,
      token,
      message: response.data?.message || 'User registered successfully.'
    };
  } catch (error) {
    throw normalizeAuthError(error);
  }
};

/**
 * Fetch the currently authenticated user's profile.
 * Integrates with GET /api/auth/me.
 * @returns {Promise<Object>}
 */
export const getCurrentUser = async () => {
  try {
    const response = await apiClient.get('/auth/me');
    return response.data?.data?.user;
  } catch (error) {
    throw normalizeAuthError(error);
  }
};

/**
 * Notify the backend of logout and clear the Bearer token from the API client.
 * Integrates with POST /api/auth/logout.
 * @returns {Promise<{ success: boolean, message: string }>}
 */
export const logout = async () => {
  try {
    const response = await apiClient.post('/auth/logout');
    return {
      success: Boolean(response.data?.success),
      message: response.data?.message || 'Logout successful.'
    };
  } catch (error) {
    throw normalizeAuthError(error);
  } finally {
    clearAuthToken();
    removeStoredToken();
  }
};

/**
 * Fetch the authenticated user's role and effective permission list.
 * Integrates with GET /api/auth/permissions.
 * @returns {Promise<{ userId: string, email: string, role: string, permissions: string[] }>}
 */
export const getPermissions = async () => {
  try {
    const response = await apiClient.get('/auth/permissions');
    return response.data?.data;
  } catch (error) {
    throw normalizeAuthError(error);
  }
};

export default {
  login,
  register,
  getCurrentUser,
  logout,
  getPermissions
};
