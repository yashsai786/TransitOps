import apiClient from './api.js';

/**
 * Retrieve aggregated operational KPIs from GET /api/dashboard/overview.
 * @param {{ signal?: AbortSignal }} [config]
 * @returns {Promise<Object | null>}
 */
export const getDashboardOverview = async (config = {}) => {
  const response = await apiClient.get('/dashboard/overview', config);
  return response.data?.data || null;
};

/**
 * Retrieve recent operational activity from GET /api/dashboard/activity.
 * @param {{ limit?: number }} [queryParams]
 * @param {{ signal?: AbortSignal }} [config]
 */
export const getDashboardActivity = async (queryParams = {}, config = {}) => {
  const params = {};
  if (queryParams.limit !== undefined && queryParams.limit !== null) {
    params.limit = queryParams.limit;
  }
  const response = await apiClient.get('/dashboard/activity', {
    ...config,
    params
  });
  return response.data?.data || { activities: [], count: 0 };
};

/**
 * Retrieve actionable operational alerts from GET /api/dashboard/alerts.
 * @param {{ limit?: number }} [queryParams]
 * @param {{ signal?: AbortSignal }} [config]
 */
export const getDashboardAlerts = async (queryParams = {}, config = {}) => {
  const params = {};
  if (queryParams.limit !== undefined && queryParams.limit !== null) {
    params.limit = queryParams.limit;
  }
  const response = await apiClient.get('/dashboard/alerts', {
    ...config,
    params
  });
  return (
    response.data?.data || {
      alerts: [],
      totalAlerts: 0,
      countsBySeverity: { critical: 0, warning: 0, information: 0 }
    }
  );
};
