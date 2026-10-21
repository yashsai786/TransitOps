import axios from 'axios';

// Default to relative '/api' so Vite proxy routes it automatically in dev,
// or fallback to VITE_API_BASE_URL if set in production.
const baseURL = import.meta.env.VITE_API_BASE_URL || '/api';

let authToken = null;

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

// Response Interceptor: Calculate latency and normalize API errors
apiClient.interceptors.response.use(
  (response) => {
    if (response.config?.metadata) {
      response.latencyMs = new Date().getTime() - response.config.metadata.startTime;
    }
    return response;
  },
  (error) => {
    const errorDetails = {
      message:
        error.response?.data?.error?.message ||
        error.response?.data?.message ||
        error.message ||
        'Network Error',
      status: error.response?.status || 0,
      code: error.response?.data?.error?.code || error.code || 'UNKNOWN_ERROR',
      isNetworkError: !error.response
    };
    return Promise.reject(errorDetails);
  }
);

export default apiClient;
