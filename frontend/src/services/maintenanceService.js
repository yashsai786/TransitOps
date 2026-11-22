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

const buildMaintenanceMutationPayload = (data = {}) => {
  const payload = {};

  if (typeof data.vehicle === 'string' && data.vehicle.trim().length > 0) {
    payload.vehicle = data.vehicle.trim();
  }
  if (typeof data.maintenanceType === 'string' && data.maintenanceType.trim().length > 0) {
    payload.maintenanceType = data.maintenanceType.trim();
  }
  if (typeof data.description === 'string') {
    payload.description = data.description.trim();
  }
  if (data.cost !== undefined && data.cost !== '') {
    payload.cost = Number(data.cost);
  }
  if (typeof data.startDate === 'string' && data.startDate.trim().length > 0) {
    payload.startDate = data.startDate.trim();
  }

  return payload;
};

/**
 * Create a new Scheduled maintenance record via POST /api/maintenance.
 * Does not mutate vehicle operational status.
 */
export const createMaintenanceLog = async (data) => {
  const payload = buildMaintenanceMutationPayload(data);
  const response = await apiClient.post('/maintenance', payload);

  return {
    maintenanceLog: response.data?.data?.maintenanceLog || null,
    message: response.data?.message || 'Scheduled maintenance record created successfully.'
  };
};

/**
 * Update an existing Scheduled maintenance record via PUT /api/maintenance/:id.
 */
export const updateMaintenanceLog = async (id, data) => {
  const payload = buildMaintenanceMutationPayload(data);
  const response = await apiClient.put(`/maintenance/${encodeURIComponent(id)}`, payload);

  return {
    maintenanceLog: response.data?.data?.maintenanceLog || null,
    message: response.data?.message || 'Maintenance record updated successfully.'
  };
};

/**
 * Permanently delete an unused Scheduled maintenance record via DELETE /api/maintenance/:id.
 */
export const deleteMaintenanceLog = async (id) => {
  const response = await apiClient.delete(`/maintenance/${encodeURIComponent(id)}`);

  return {
    maintenanceLog: response.data?.data?.maintenanceLog || null,
    message: response.data?.message || 'Maintenance record deleted successfully.'
  };
};

/**
 * Atomically start a Scheduled maintenance order (Available -> In Shop) via PATCH /api/maintenance/:id/start.
 */
export const startMaintenance = async (id) => {
  const response = await apiClient.patch(`/maintenance/${encodeURIComponent(id)}/start`, {});

  return {
    maintenanceLog: response.data?.data?.maintenanceLog || null,
    message: response.data?.message || 'Maintenance started and vehicle marked In Shop.'
  };
};

/**
 * Atomically complete an In Progress maintenance order via PATCH /api/maintenance/:id/complete.
 */
export const completeMaintenance = async (id, data = {}) => {
  const payload = {
    cost: Number(data.cost)
  };
  if (typeof data.description === 'string' && data.description.trim().length > 0) {
    payload.description = data.description.trim();
  }

  const response = await apiClient.patch(`/maintenance/${encodeURIComponent(id)}/complete`, payload);

  return {
    maintenanceLog: response.data?.data?.maintenanceLog || null,
    expenseRecorded: Boolean(response.data?.data?.expenseRecorded),
    synchronizedExpenseId: response.data?.data?.synchronizedExpenseId || null,
    message: response.data?.message || 'Maintenance completed and vehicle released to Available.'
  };
};

/**
 * Cancel a Scheduled or In Progress maintenance order via PATCH /api/maintenance/:id/cancel.
 */
export const cancelMaintenance = async (id, data = {}) => {
  const payload = {
    cancellationReason:
      typeof data.cancellationReason === 'string' ? data.cancellationReason.trim() : ''
  };
  if (data.cost !== undefined && data.cost !== '') {
    payload.cost = Number(data.cost);
  }
  if (data.confirmSafeToReturn !== undefined) {
    payload.confirmSafeToReturn = Boolean(data.confirmSafeToReturn);
  }

  const response = await apiClient.patch(`/maintenance/${encodeURIComponent(id)}/cancel`, payload);

  return {
    maintenanceLog: response.data?.data?.maintenanceLog || null,
    expenseRecorded: Boolean(response.data?.data?.expenseRecorded),
    synchronizedExpenseId: response.data?.data?.synchronizedExpenseId || null,
    message: response.data?.message || 'Maintenance record cancelled successfully.'
  };
};
