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

const buildTripMutationPayload = (data = {}) => {
  const payload = {};

  if (typeof data.source === 'string') {
    payload.source = data.source.trim();
  }
  if (typeof data.destination === 'string') {
    payload.destination = data.destination.trim();
  }
  if (typeof data.vehicle === 'string' && data.vehicle.trim().length > 0) {
    payload.vehicle = data.vehicle.trim();
  }
  if (typeof data.driver === 'string' && data.driver.trim().length > 0) {
    payload.driver = data.driver.trim();
  }
  if (data.cargoWeight !== undefined && data.cargoWeight !== '') {
    payload.cargoWeight = Number(data.cargoWeight);
  }
  if (data.plannedDistance !== undefined && data.plannedDistance !== '') {
    payload.plannedDistance = Number(data.plannedDistance);
  }
  if (data.sourceCoordinates !== undefined) {
    payload.sourceCoordinates = data.sourceCoordinates;
  }
  if (data.destinationCoordinates !== undefined) {
    payload.destinationCoordinates = data.destinationCoordinates;
  }

  return payload;
};

/**
 * Create a new Draft trip via POST /api/trips.
 * Does not dispatch or alter vehicle/driver statuses.
 * @param {Object} data
 * @returns {Promise<{ trip: Object, message: string }>}
 */
export const createTrip = async (data) => {
  const payload = buildTripMutationPayload(data);
  const response = await apiClient.post('/trips', payload);

  return {
    trip: response.data?.data?.trip || null,
    message: response.data?.message || 'Draft trip created successfully.'
  };
};

/**
 * Update an existing Draft trip via PUT /api/trips/:id.
 * @param {string} id
 * @param {Object} data
 * @returns {Promise<{ trip: Object, message: string }>}
 */
export const updateTrip = async (id, data) => {
  const payload = buildTripMutationPayload(data);
  const response = await apiClient.put(`/trips/${encodeURIComponent(id)}`, payload);

  return {
    trip: response.data?.data?.trip || null,
    message: response.data?.message || 'Trip updated successfully.'
  };
};

/**
 * Permanently delete an unused Draft trip via DELETE /api/trips/:id.
 * @param {string} id
 * @returns {Promise<{ trip: Object, message: string }>}
 */
export const deleteTrip = async (id) => {
  const response = await apiClient.delete(`/trips/${encodeURIComponent(id)}`);

  return {
    trip: response.data?.data?.trip || null,
    message: response.data?.message || 'Trip deleted successfully.'
  };
};

/**
 * Atomically dispatch a Draft trip via PATCH /api/trips/:id/dispatch.
 * @param {string} id
 * @returns {Promise<{ trip: Object, message: string }>}
 */
export const dispatchTrip = async (id) => {
  const response = await apiClient.patch(`/trips/${encodeURIComponent(id)}/dispatch`);

  return {
    trip: response.data?.data?.trip || null,
    message: response.data?.message || 'Trip dispatched successfully.'
  };
};

/**
 * Atomically complete a Dispatched trip via PATCH /api/trips/:id/complete.
 * @param {string} id
 * @param {{ finalOdometer: number | string, fuelConsumed: number | string }} data
 * @returns {Promise<{ trip: Object, message: string }>}
 */
export const completeTrip = async (id, data = {}) => {
  const payload = {
    finalOdometer: Number(data.finalOdometer),
    fuelConsumed: Number(data.fuelConsumed)
  };
  const response = await apiClient.patch(`/trips/${encodeURIComponent(id)}/complete`, payload);

  return {
    trip: response.data?.data?.trip || null,
    message: response.data?.message || 'Trip completed successfully.'
  };
};

/**
 * Cancel a Draft or Dispatched trip via PATCH /api/trips/:id/cancel.
 * @param {string} id
 * @param {{ cancellationReason: string, noMovementOccurred?: boolean, finalOdometer?: number | string, fuelConsumed?: number | string }} data
 * @returns {Promise<{ trip: Object, message: string }>}
 */
export const cancelTrip = async (id, data = {}) => {
  const payload = {
    cancellationReason: typeof data.cancellationReason === 'string' ? data.cancellationReason.trim() : ''
  };

  if (data.noMovementOccurred === true) {
    payload.noMovementOccurred = true;
  }
  if (data.finalOdometer !== undefined && data.finalOdometer !== '') {
    payload.finalOdometer = Number(data.finalOdometer);
  }
  if (data.fuelConsumed !== undefined && data.fuelConsumed !== '') {
    payload.fuelConsumed = Number(data.fuelConsumed);
  }

  const response = await apiClient.patch(`/trips/${encodeURIComponent(id)}/cancel`, payload);

  return {
    trip: response.data?.data?.trip || null,
    message: response.data?.message || 'Trip cancelled successfully.'
  };
};

/**
 * Retrieve eligible vehicles for trip planning via GET /api/trips/eligible-vehicles.
 * @param {Object} [queryParams]
 * @param {Object} [config]
 * @returns {Promise<{ vehicles: Array, pagination: Object, count: number }>}
 */
export const getEligibleVehicles = async (queryParams = {}, config = {}) => {
  const params = {};

  if (queryParams.cargoWeight !== undefined && queryParams.cargoWeight !== '' && Number(queryParams.cargoWeight) > 0) {
    params.cargoWeight = Number(queryParams.cargoWeight);
  }
  if (typeof queryParams.type === 'string' && queryParams.type.trim().length > 0) {
    params.type = queryParams.type.trim();
  }
  if (typeof queryParams.search === 'string' && queryParams.search.trim().length > 0) {
    params.search = queryParams.search.trim();
  }
  if (queryParams.page !== undefined && queryParams.page !== '') {
    params.page = queryParams.page;
  }
  if (queryParams.limit !== undefined && queryParams.limit !== '') {
    params.limit = queryParams.limit;
  }

  const response = await apiClient.get('/trips/eligible-vehicles', {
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
 * Retrieve eligible drivers for trip planning via GET /api/trips/eligible-drivers.
 * @param {Object} [queryParams]
 * @param {Object} [config]
 * @returns {Promise<{ drivers: Array, pagination: Object, count: number }>}
 */
export const getEligibleDrivers = async (queryParams = {}, config = {}) => {
  const params = {};

  if (typeof queryParams.search === 'string' && queryParams.search.trim().length > 0) {
    params.search = queryParams.search.trim();
  }
  if (
    typeof queryParams.licenseCategory === 'string' &&
    queryParams.licenseCategory.trim().length > 0
  ) {
    params.licenseCategory = queryParams.licenseCategory.trim();
  }
  if (queryParams.page !== undefined && queryParams.page !== '') {
    params.page = queryParams.page;
  }
  if (queryParams.limit !== undefined && queryParams.limit !== '') {
    params.limit = queryParams.limit;
  }

  const response = await apiClient.get('/trips/eligible-drivers', {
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

export default {
  getTrips,
  getTripById,
  createTrip,
  updateTrip,
  deleteTrip,
  dispatchTrip,
  completeTrip,
  cancelTrip,
  getEligibleVehicles,
  getEligibleDrivers
};
