import apiClient from './api.js';

const DEFAULT_PAGINATION = {
  page: 1,
  limit: 10,
  totalRecords: 0,
  totalPages: 0,
  hasNextPage: false,
  hasPrevPage: false
};

const buildTripQueryParams = (queryParams = {}) => {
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
  if (typeof queryParams.driverId === 'string' && queryParams.driverId.trim().length > 0) {
    params.driverId = queryParams.driverId.trim();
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
 * Retrieve paginated, filtered, and sorted trips from GET /api/trips.
 * @param {Object} [queryParams]
 * @param {Object} [config]
 * @returns {Promise<{ trips: Array, pagination: Object, count: number }>}
 */
export const getTrips = async (queryParams = {}, config = {}) => {
  const params = buildTripQueryParams(queryParams);
  const response = await apiClient.get('/trips', {
    ...config,
    params
  });

  const payload = response.data?.data || {};
  return {
    trips: Array.isArray(payload.trips) ? payload.trips : [],
    pagination: payload.pagination || DEFAULT_PAGINATION,
    count: response.data?.count ?? 0
  };
};

/**
 * Retrieve a single trip record by ID from GET /api/trips/:id.
 * @param {string} id
 * @param {Object} [config]
 * @returns {Promise<Object | null>}
 */
export const getTripById = async (id, config = {}) => {
  const response = await apiClient.get(`/trips/${encodeURIComponent(id)}`, config);
  return response.data?.data?.trip || null;
};

export default {
  getTrips,
  getTripById
};
