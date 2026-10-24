import axios from 'axios';

// Default to relative '/api' so Vite proxy routes it automatically in dev,
// or fallback to VITE_API_BASE_URL if set in production.
const baseURL = import.meta.env.VITE_API_BASE_URL || '/api';

/**
 * Storage key for persisted JWT access token.
 * Note: Storing JWTs in localStorage carries XSS exposure risks;
 * always sanitize rendered content and enforce authorization server-side.
 */
export const AUTH_TOKEN_STORAGE_KEY = 'transitops_token';

let authToken = null;
let onUnauthorizedHandler = null;
let onForbiddenHandler = null;

export const getStoredToken = () => {
  try {
    const value = window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
    return value && value.trim().length > 0 ? value.trim() : null;
  } catch {
    return null;
  }
};

export const saveStoredToken = (token) => {
  try {
    if (typeof token === 'string' && token.trim().length > 0) {
      window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token.trim());
    } else {
      window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
};

export const removeStoredToken = () => {
  try {
    window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
};

export const apiClient = axios.create({
  baseURL,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json'
  }
});

/**
 * Configure or clear the Bearer token on the shared API client.
 * @param {string | null} token - JWT access token, or null/empty to clear
 */
export const setAuthToken = (token) => {
  if (typeof token === 'string' && token.trim().length > 0) {
    authToken = token.trim();
    apiClient.defaults.headers.common.Authorization = `Bearer ${authToken}`;
  } else {
    authToken = null;
    delete apiClient.defaults.headers.common.Authorization;
  }
};

/**
 * Clear the configured Bearer token from the shared API client.
 */
export const clearAuthToken = () => {
  setAuthToken(null);
};

/**
 * Register centralized 401/403 session callbacks from AuthContext.
 * Prevents duplicate interceptors while allowing reactive state cleanup and navigation.
 */
export const registerAuthHandlers = ({ onUnauthorized, onForbidden } = {}) => {
  onUnauthorizedHandler = typeof onUnauthorized === 'function' ? onUnauthorized : null;
  onForbiddenHandler = typeof onForbidden === 'function' ? onForbidden : null;

  return () => {
    onUnauthorizedHandler = null;
    onForbiddenHandler = null;
  };
};

// Request Interceptor: Attach request start time for latency calculation and Bearer token
apiClient.interceptors.request.use(
  (config) => {
    config.metadata = { startTime: new Date().getTime() };

    if (authToken && !config.headers?.Authorization) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${authToken}`;
    }

    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response Interceptor: Calculate latency, normalize API errors, and handle 401/403 lifecycle
apiClient.interceptors.response.use(
  (response) => {
    if (response.config?.metadata) {
      response.latencyMs = new Date().getTime() - response.config.metadata.startTime;
    }
    return response;
  },
  (error) => {
    const status = error.response?.status || 0;
    const code = error.response?.data?.error?.code || error.code || 'UNKNOWN_ERROR';
    const requestUrl = error.config?.url || '';

    const errorDetails = {
      message:
        error.response?.data?.error?.message ||
        error.response?.data?.message ||
        error.message ||
        'Network Error',
      status,
      code,
      isNetworkError: !error.response
    };

    const isAuthCredentialRequest =
      requestUrl.includes('/auth/login') ||
      requestUrl.includes('/auth/register') ||
      requestUrl.includes('/auth/logout');
    const isPublicHealthRequest = requestUrl.includes('/health');

    if (!isAuthCredentialRequest && !isPublicHealthRequest) {
      if (status === 401 || (status === 403 && code === 'ACCOUNT_DEACTIVATED')) {
        clearAuthToken();
        removeStoredToken();
        if (onUnauthorizedHandler) {
          onUnauthorizedHandler(errorDetails);
        }
      } else if (status === 403) {
        if (onForbiddenHandler) {
          onForbiddenHandler(errorDetails);
        }
      }
    }

    return Promise.reject(errorDetails);
  }
);

export default apiClient;
