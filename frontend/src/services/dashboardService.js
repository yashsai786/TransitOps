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
