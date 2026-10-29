import apiClient from './api.js';

const DEFAULT_PAGINATION = {
  page: 1,
  limit: 10,
  totalRecords: 0,
  totalPages: 0,
  hasNextPage: false,
  hasPrevPage: false
};

/**
 * Normalize query parameters by stripping empty/undefined/null fields.
 * @param {Object} queryParams
 * @returns {Object}
 */
const buildVehicleQueryParams = (queryParams = {}) => {
  const params = {};

  if (typeof queryParams.search === 'string' && queryParams.search.trim().length > 0) {
    params.search = queryParams.search.trim();
  }
  if (typeof queryParams.status === 'string' && queryParams.status.trim().length > 0) {
    params.status = queryParams.status.trim();
  }
  if (typeof queryParams.type === 'string' && queryParams.type.trim().length > 0) {
    params.type = queryParams.type.trim();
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
 * Retrieve paginated, filtered, and sorted vehicles from GET /api/vehicles.
 * @param {Object} [queryParams]
 * @param {Object} [config] - Optional Axios request config (e.g., AbortSignal)
 * @returns {Promise<{ vehicles: Array, pagination: Object, count: number }>}
 */
export const getVehicles = async (queryParams = {}, config = {}) => {
  const params = buildVehicleQueryParams(queryParams);
  const response = await apiClient.get('/vehicles', {
    ...config,
    params
  });

  const payload = response.data?.data || {};
  return {
    vehicles: Array.isArray(payload.vehicles) ? payload.vehicles : [],
    pagination: payload.pagination || DEFAULT_PAGINATION,
    count: response.data?.count ?? 0
  };
};

/**
 * Retrieve a single vehicle record by ID from GET /api/vehicles/:id.
 * @param {string} id
 * @param {Object} [config]
 * @returns {Promise<Object | null>}
 */
export const getVehicleById = async (id, config = {}) => {
  const response = await apiClient.get(`/vehicles/${encodeURIComponent(id)}`, config);
  return response.data?.data?.vehicle || null;
};

export default {
  getVehicles,
  getVehicleById
};
