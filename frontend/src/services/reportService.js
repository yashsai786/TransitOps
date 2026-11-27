import apiClient from './api.js';

const buildReportParams = (queryParams = {}) => {
  const params = {};
  if (queryParams.vehicleType) params.vehicleType = queryParams.vehicleType;
  if (queryParams.vehicleId) params.vehicleId = queryParams.vehicleId;
  if (queryParams.startDate) params.startDate = queryParams.startDate;
  if (queryParams.endDate) params.endDate = queryParams.endDate;
  if (queryParams.granularity) params.granularity = queryParams.granularity;
  if (queryParams.page !== undefined && queryParams.page !== null) params.page = queryParams.page;
  if (queryParams.limit !== undefined && queryParams.limit !== null) params.limit = queryParams.limit;
  if (queryParams.sortBy) params.sortBy = queryParams.sortBy;
  if (queryParams.sortOrder) params.sortOrder = queryParams.sortOrder;
  return params;
};

/**
 * Retrieve vehicle-wise, fleet-wide, and historical trend fuel efficiency metrics.
 * GET /api/reports/fuel-efficiency
 */
export const getFuelEfficiency = async (queryParams = {}, config = {}) => {
  const response = await apiClient.get('/reports/fuel-efficiency', {
    ...config,
    params: buildReportParams(queryParams)
  });
  return response.data?.data || null;
};

/**
 * Retrieve operational expenditure breakdown, reconciliation status, cost/km, and financial trends.
 * GET /api/reports/operating-costs
 */
export const getOperatingCosts = async (queryParams = {}, config = {}) => {
  const response = await apiClient.get('/reports/operating-costs', {
    ...config,
    params: buildReportParams(queryParams)
  });
  return response.data?.data || null;
};

/**
 * Retrieve vehicle-wise and fleet-wide ROI, operating surplus/margin, and data completeness metrics.
 * GET /api/reports/vehicle-performance
 */
export const getVehiclePerformance = async (queryParams = {}, config = {}) => {
  const response = await apiClient.get('/reports/vehicle-performance', {
    ...config,
    params: buildReportParams(queryParams)
  });
  return response.data?.data || null;
};
