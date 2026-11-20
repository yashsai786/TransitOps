import apiClient from './api.js';

const DEFAULT_PAGINATION = {
  page: 1,
  limit: 10,
  totalRecords: 0,
  totalPages: 0,
  hasNextPage: false,
  hasPrevPage: false
};

const buildFuelQueryParams = (queryParams = {}) => {
  const params = {};

  if (typeof queryParams.search === 'string' && queryParams.search.trim().length > 0) {
    params.search = queryParams.search.trim();
  }
  if (typeof queryParams.vehicleId === 'string' && queryParams.vehicleId.trim().length > 0) {
    params.vehicleId = queryParams.vehicleId.trim();
  }
  if (typeof queryParams.tripId === 'string' && queryParams.tripId.trim().length > 0) {
    params.tripId = queryParams.tripId.trim();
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

const buildFuelMutationPayload = (data = {}) => {
  const payload = {};

  if (typeof data.vehicle === 'string' && data.vehicle.trim().length > 0) {
    payload.vehicle = data.vehicle.trim();
  }
  if (data.trip === null || data.trip === '') {
    payload.trip = null;
  } else if (typeof data.trip === 'string' && data.trip.trim().length > 0) {
    payload.trip = data.trip.trim();
  }
  if (data.liters !== undefined && data.liters !== '') {
    payload.liters = Number(data.liters);
  }
  if (data.cost !== undefined && data.cost !== '') {
    payload.cost = Number(data.cost);
  }
  if (typeof data.date === 'string' && data.date.trim().length > 0) {
    payload.date = data.date.trim();
  }

  return payload;
};

/**
 * Retrieve paginated, filtered, and sorted fuel logs from GET /api/fuel.
 */
export const getFuelLogs = async (queryParams = {}, config = {}) => {
  const params = buildFuelQueryParams(queryParams);
  const response = await apiClient.get('/fuel', {
    ...config,
    params
  });

  const payload = response.data?.data || {};
  return {
    fuelLogs: Array.isArray(payload.fuelLogs) ? payload.fuelLogs : [],
    pagination: payload.pagination || DEFAULT_PAGINATION,
    count: response.data?.count ?? 0
  };
};

/**
 * Retrieve a single fuel log by ID from GET /api/fuel/:id.
 */
export const getFuelLogById = async (id, config = {}) => {
  const response = await apiClient.get(`/fuel/${encodeURIComponent(id)}`, config);
  return response.data?.data?.fuelLog || null;
};

/**
 * Record a new fuel purchase via POST /api/fuel.
 */
export const createFuelLog = async (data, options = {}) => {
  const payload = buildFuelMutationPayload(data);
  const headers = {};
  if (typeof options.idempotencyKey === 'string' && options.idempotencyKey.trim()) {
    headers['Idempotency-Key'] = options.idempotencyKey.trim();
  }

  const response = await apiClient.post('/fuel', payload, { headers });

  return {
    fuelLog: response.data?.data?.fuelLog || null,
    idempotent: Boolean(response.data?.idempotent),
    message: response.data?.message || 'Fuel log recorded successfully.'
  };
};

/**
 * Update an existing fuel purchase record via PUT /api/fuel/:id.
 */
export const updateFuelLog = async (id, data) => {
  const payload = buildFuelMutationPayload(data);
  const response = await apiClient.put(`/fuel/${encodeURIComponent(id)}`, payload);

  return {
    fuelLog: response.data?.data?.fuelLog || null,
    message: response.data?.message || 'Fuel log updated successfully.'
  };
};

/**
 * Delete a fuel purchase record via DELETE /api/fuel/:id.
 */
export const deleteFuelLog = async (id) => {
  const response = await apiClient.delete(`/fuel/${encodeURIComponent(id)}`);

  return {
    fuelLog: response.data?.data?.fuelLog || null,
    message: response.data?.message || 'Fuel log deleted successfully.'
  };
};

/**
 * Calculate cost per litre safely without dividing by zero.
 */
export const calculateCostPerLitre = (cost, liters) => {
  if (
    typeof cost !== 'number' ||
    !Number.isFinite(cost) ||
    cost < 0 ||
    typeof liters !== 'number' ||
    !Number.isFinite(liters) ||
    liters <= 0
  ) {
    return null;
  }
  return Number((cost / liters).toFixed(2));
};
