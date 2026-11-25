import apiClient from './api.js';

/**
 * Retrieve aggregated operational KPIs from GET /api/dashboard/overview.
 * @param {{ vehicleType?: string, vehicleId?: string }} [queryParams]
 * @param {{ signal?: AbortSignal }} [config]
 * @returns {Promise<Object | null>}
 */
export const getDashboardOverview = async (queryParams = {}, config = {}) => {
  const params = {};
  if (queryParams.vehicleType) params.vehicleType = queryParams.vehicleType;
  if (queryParams.vehicleId) params.vehicleId = queryParams.vehicleId;

  const response = await apiClient.get('/dashboard/overview', {
    ...config,
    params
  });
  return response.data?.data || null;
};

/**
 * Retrieve filtered fleet status, utilization, vehicle type, and historical trip activity charts.
 * @param {{
 *   vehicleType?: string,
 *   vehicleId?: string,
 *   startDate?: string,
 *   endDate?: string,
 *   granularity?: string
 * }} [queryParams]
 * @param {{ signal?: AbortSignal }} [config]
 * @returns {Promise<Object | null>}
 */
export const getDashboardCharts = async (queryParams = {}, config = {}) => {
  const params = {};
  if (queryParams.vehicleType) params.vehicleType = queryParams.vehicleType;
  if (queryParams.vehicleId) params.vehicleId = queryParams.vehicleId;
  if (queryParams.startDate) params.startDate = queryParams.startDate;
  if (queryParams.endDate) params.endDate = queryParams.endDate;
  if (queryParams.granularity) params.granularity = queryParams.granularity;

  const response = await apiClient.get('/dashboard/charts', {
    ...config,
    params
  });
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
