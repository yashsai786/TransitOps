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

/**
 * Extract only permitted driver creation/editing fields.
 * Never passes direct status overrides or unexpected properties.
 */
const buildDriverMutationPayload = (data = {}) => {
  const payload = {};

  if (typeof data.name === 'string') {
    payload.name = data.name.trim();
  }
  if (typeof data.licenseNumber === 'string') {
    payload.licenseNumber = data.licenseNumber.trim().toUpperCase();
  }
  if (typeof data.licenseCategory === 'string') {
    payload.licenseCategory = data.licenseCategory.trim();
  }
  if (typeof data.licenseExpiryDate === 'string' && data.licenseExpiryDate.trim().length > 0) {
    payload.licenseExpiryDate = data.licenseExpiryDate.trim();
  }
  if (typeof data.contactNumber === 'string') {
    payload.contactNumber = data.contactNumber.trim();
  }
  if (data.safetyScore !== undefined && data.safetyScore !== '') {
    payload.safetyScore = Number(data.safetyScore);
  }

  return payload;
};

/**
 * Register a new driver via POST /api/drivers.
 * Backend assigns default Available status and safetyScore (100 if omitted).
 * @param {Object} data
 * @returns {Promise<{ driver: Object, message: string }>}
 */
export const createDriver = async (data) => {
  const payload = buildDriverMutationPayload(data);
  const response = await apiClient.post('/drivers', payload);

  return {
    driver: response.data?.data?.driver || null,
    message: response.data?.message || 'Driver registered successfully.'
  };
};

/**
 * Update editable driver fields via PUT /api/drivers/:id.
 * @param {string} id
 * @param {Object} data
 * @returns {Promise<{ driver: Object, message: string }>}
 */
export const updateDriver = async (id, data) => {
  const payload = buildDriverMutationPayload(data);
  const response = await apiClient.put(`/drivers/${encodeURIComponent(id)}`, payload);

  return {
    driver: response.data?.data?.driver || null,
    message: response.data?.message || 'Driver updated successfully.'
  };
};

/**
 * Transition a driver status via PATCH /api/drivers/:id/status.
 * Backend enforces valid transitions, expiry rules, and active trip safeguards.
 * @param {string} id
 * @param {string} status - 'Available' | 'Off Duty' | 'Suspended'
 * @returns {Promise<{ driver: Object, message: string }>}
 */
export const updateDriverStatus = async (id, status) => {
  const response = await apiClient.patch(`/drivers/${encodeURIComponent(id)}/status`, {
    status
  });

  return {
    driver: response.data?.data?.driver || null,
    message: response.data?.message || `Driver status updated to ${status}.`
  };
};

/**
 * Permanently delete an unused driver record via DELETE /api/drivers/:id.
 * @param {string} id
 * @returns {Promise<{ driver: Object, message: string }>}
 */
export const deleteDriver = async (id) => {
  const response = await apiClient.delete(`/drivers/${encodeURIComponent(id)}`);

  return {
    driver: response.data?.data?.driver || null,
    message: response.data?.message || 'Driver deleted successfully.'
  };
};

export default {
  getDrivers,
  getDriverById,
  createDriver,
  updateDriver,
  updateDriverStatus,
  deleteDriver
};
