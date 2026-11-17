import apiClient from './api.js';

const DEFAULT_PAGINATION = {
  page: 1,
  limit: 10,
  totalRecords: 0,
  totalPages: 0,
  hasNextPage: false,
  hasPrevPage: false
};

const buildMaintenanceQueryParams = (queryParams = {}) => {
  const params = {};

  if (typeof queryParams.search === 'string' && queryParams.search.trim().length > 0) {
    params.search = queryParams.search.trim();
  }
  if (typeof queryParams.status === 'string' && queryParams.status.trim().length > 0) {
    params.status = queryParams.status.trim();
  }
  if (typeof queryParams.vehicleId === 'string' && queryParams.vehicleId.trim().length > 0) {
    params.vehicleId = queryParams.vehicleId.trim();
  }
  if (
    typeof queryParams.maintenanceType === 'string' &&
    queryParams.maintenanceType.trim().length > 0
  ) {
    params.maintenanceType = queryParams.maintenanceType.trim();
  }
  if (typeof queryParams.startDate === 'string' && queryParams.startDate.trim().length > 0) {
    params.startDate = queryParams.startDate.trim();
  }
  if (typeof queryParams.endDate === 'string' && queryParams.endDate.trim().length > 0) {
    params.endDate = queryParams.endDate.trim();
  }
  if (typeof queryParams.sortBy === 'string' && queryParams.sortBy.trim().length > 0) {
    params.sortBy = queryParams.sortBy.trim();
  }
  if (typeof queryParams.sortOrder === 'string' && queryParams.sortOrder.trim().length > 0) {
    params.sortOrder = queryParams.sortOrder.trim();
  }
  if (queryParams.page !== undefined && queryParams.page !== null && queryParams.page !== '') {
    params.page = queryParams.page;
  }
  if (queryParams.limit !== undefined && queryParams.limit !== null && queryParams.limit !== '') {
    params.limit = queryParams.limit;
  }

  return params;
};

/**
 * Retrieve paginated, filtered, and sorted maintenance logs from GET /api/maintenance.
 * @param {Object} [queryParams]
 * @param {Object} [config]
 * @returns {Promise<{ maintenanceLogs: Array, pagination: Object, count: number }>}
 */
export const getMaintenanceLogs = async (queryParams = {}, config = {}) => {
  const params = buildMaintenanceQueryParams(queryParams);
  const response = await apiClient.get('/maintenance', {
    ...config,
    params
  });

  const payload = response.data?.data || {};
  return {
    maintenanceLogs: Array.isArray(payload.maintenanceLogs) ? payload.maintenanceLogs : [],
    pagination: payload.pagination || DEFAULT_PAGINATION,
    count: response.data?.count ?? 0
  };
};

/**
 * Retrieve a single maintenance log by ID from GET /api/maintenance/:id.
 * @param {string} id
 * @param {Object} [config]
 * @returns {Promise<Object | null>}
 */
export const getMaintenanceLogById = async (id, config = {}) => {
  const response = await apiClient.get(`/maintenance/${encodeURIComponent(id)}`, config);
  return response.data?.data?.maintenanceLog || null;
};
