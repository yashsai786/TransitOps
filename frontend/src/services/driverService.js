import apiClient from './api.js';

const DEFAULT_PAGINATION = {
  page: 1,
  limit: 10,
  totalRecords: 0,
  totalPages: 0,
  hasNextPage: false,
  hasPrevPage: false
};

const buildDriverQueryParams = (queryParams = {}) => {
  const params = {};

  if (typeof queryParams.search === 'string' && queryParams.search.trim().length > 0) {
    params.search = queryParams.search.trim();
  }
  if (typeof queryParams.status === 'string' && queryParams.status.trim().length > 0) {
    params.status = queryParams.status.trim();
  }
  if (
    typeof queryParams.licenseCategory === 'string' &&
    queryParams.licenseCategory.trim().length > 0
  ) {
    params.licenseCategory = queryParams.licenseCategory.trim();
  }
  if (typeof queryParams.compliance === 'string' && queryParams.compliance.trim().length > 0) {
    params.compliance = queryParams.compliance.trim();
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
 * Retrieve paginated, filtered, and sorted drivers from GET /api/drivers.
 * @param {Object} [queryParams]
 * @param {Object} [config]
 * @returns {Promise<{ drivers: Array, pagination: Object, count: number }>}
 */
export const getDrivers = async (queryParams = {}, config = {}) => {
  const params = buildDriverQueryParams(queryParams);
  const response = await apiClient.get('/drivers', {
    ...config,
    params
  });

  const payload = response.data?.data || {};
  return {
    drivers: Array.isArray(payload.drivers) ? payload.drivers : [],
    pagination: payload.pagination || DEFAULT_PAGINATION,
    count: response.data?.count ?? 0
  };
};

/**
 * Retrieve a single driver record by ID from GET /api/drivers/:id.
 * @param {string} id
 * @param {Object} [config]
 * @returns {Promise<Object | null>}
 */
export const getDriverById = async (id, config = {}) => {
  const response = await apiClient.get(`/drivers/${encodeURIComponent(id)}`, config);
  return response.data?.data?.driver || null;
};

export default {
  getDrivers,
  getDriverById
};
