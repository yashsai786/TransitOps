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

/**
 * Extract only permitted vehicle creation/editing fields.
 * Never passes direct status overrides or unexpected properties.
 */
const buildVehicleMutationPayload = (data = {}) => {
  const payload = {};

  if (typeof data.registrationNumber === 'string') {
    payload.registrationNumber = data.registrationNumber.trim().toUpperCase();
  }
  if (typeof data.model === 'string') {
    payload.model = data.model.trim();
  }
  if (typeof data.type === 'string') {
    payload.type = data.type.trim();
  }
  if (data.maxLoadCapacity !== undefined) {
    payload.maxLoadCapacity = Number(data.maxLoadCapacity);
  }
  if (data.odometer !== undefined) {
    payload.odometer = Number(data.odometer);
  }
  if (data.acquisitionCost !== undefined) {
    payload.acquisitionCost = Number(data.acquisitionCost);
  }

  return payload;
};

/**
 * Register a new vehicle via POST /api/vehicles.
 * Backend assigns default Available status.
 * @param {Object} data
 * @returns {Promise<{ vehicle: Object, message: string }>}
 */
export const createVehicle = async (data) => {
  const payload = buildVehicleMutationPayload(data);
  const response = await apiClient.post('/vehicles', payload);

  return {
    vehicle: response.data?.data?.vehicle || null,
    message: response.data?.message || 'Vehicle registered successfully.'
  };
};

/**
 * Update editable vehicle attributes via PUT /api/vehicles/:id.
 * @param {string} id
 * @param {Object} data
 * @returns {Promise<{ vehicle: Object, message: string }>}
 */
export const updateVehicle = async (id, data) => {
  const payload = buildVehicleMutationPayload(data);
  const response = await apiClient.put(`/vehicles/${encodeURIComponent(id)}`, payload);

  return {
    vehicle: response.data?.data?.vehicle || null,
    message: response.data?.message || 'Vehicle updated successfully.'
  };
};

/**
 * Retire an Available vehicle via PATCH /api/vehicles/:id/retire.
 * @param {string} id
 * @returns {Promise<{ vehicle: Object, message: string }>}
 */
export const retireVehicle = async (id) => {
  const response = await apiClient.patch(`/vehicles/${encodeURIComponent(id)}/retire`);

  return {
    vehicle: response.data?.data?.vehicle || null,
    message: response.data?.message || 'Vehicle retired successfully.'
  };
};

/**
 * Permanently delete an unused vehicle record via DELETE /api/vehicles/:id.
 * @param {string} id
 * @returns {Promise<{ vehicle: Object, message: string }>}
 */
export const deleteVehicle = async (id) => {
  const response = await apiClient.delete(`/vehicles/${encodeURIComponent(id)}`);

  return {
    vehicle: response.data?.data?.vehicle || null,
    message: response.data?.message || 'Vehicle deleted successfully.'
  };
};

export default {
  getVehicles,
  getVehicleById,
  createVehicle,
  updateVehicle,
  retireVehicle,
  deleteVehicle
};
