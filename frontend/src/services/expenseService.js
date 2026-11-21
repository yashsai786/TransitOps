import apiClient from './api.js';

const DEFAULT_PAGINATION = {
  page: 1,
  limit: 10,
  totalRecords: 0,
  totalPages: 0,
  hasNextPage: false,
  hasPrevPage: false
};

const buildExpenseQueryParams = (queryParams = {}) => {
  const params = {};

  if (typeof queryParams.search === 'string' && queryParams.search.trim().length > 0) {
    params.search = queryParams.search.trim();
  }
  if (typeof queryParams.category === 'string' && queryParams.category.trim().length > 0) {
    params.category = queryParams.category.trim();
  }
  if (typeof queryParams.sourceType === 'string' && queryParams.sourceType.trim().length > 0) {
    params.sourceType = queryParams.sourceType.trim();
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

const buildExpenseMutationPayload = (data = {}) => {
  const payload = {};

  if (typeof data.vehicle === 'string' && data.vehicle.trim().length > 0) {
    payload.vehicle = data.vehicle.trim();
  }
  if (data.trip === null || data.trip === '') {
    payload.trip = null;
  } else if (typeof data.trip === 'string' && data.trip.trim().length > 0) {
    payload.trip = data.trip.trim();
  }
  if (typeof data.category === 'string' && data.category.trim().length > 0) {
    payload.category = data.category.trim();
  }
  if (data.amount !== undefined && data.amount !== '') {
    payload.amount = Number(data.amount);
  }
  if (typeof data.description === 'string') {
    payload.description = data.description.trim();
  }
  if (typeof data.date === 'string' && data.date.trim().length > 0) {
    payload.date = data.date.trim();
  }

  return payload;
};

/**
 * Retrieve paginated, filtered, and sorted operational expenses from GET /api/expenses.
 */
export const getExpenses = async (queryParams = {}, config = {}) => {
  const params = buildExpenseQueryParams(queryParams);
  const response = await apiClient.get('/expenses', {
    ...config,
    params
  });

  const payload = response.data?.data || {};
  return {
    expenses: Array.isArray(payload.expenses) ? payload.expenses : [],
    pagination: payload.pagination || DEFAULT_PAGINATION,
    count: response.data?.count ?? 0
  };
};

/**
 * Retrieve a single expense record by ID from GET /api/expenses/:id.
 */
export const getExpenseById = async (id, config = {}) => {
  const response = await apiClient.get(`/expenses/${encodeURIComponent(id)}`, config);
  return response.data?.data?.expense || null;
};

/**
 * Create a manually recorded operational expense via POST /api/expenses.
 */
export const createExpense = async (data) => {
  const payload = buildExpenseMutationPayload(data);
  const response = await apiClient.post('/expenses', payload);

  return {
    expense: response.data?.data?.expense || null,
    message: response.data?.message || 'Operational expense recorded successfully.'
  };
};

/**
 * Update an eligible manual expense via PUT /api/expenses/:id.
 */
export const updateExpense = async (id, data) => {
  const payload = buildExpenseMutationPayload(data);
  const response = await apiClient.put(`/expenses/${encodeURIComponent(id)}`, payload);

  return {
    expense: response.data?.data?.expense || null,
    message: response.data?.message || 'Operational expense updated successfully.'
  };
};

/**
 * Delete an eligible manual expense via DELETE /api/expenses/:id.
 */
export const deleteExpense = async (id) => {
  const response = await apiClient.delete(`/expenses/${encodeURIComponent(id)}`);

  return {
    expense: response.data?.data?.expense || null,
    message: response.data?.message || 'Operational expense deleted successfully.'
  };
};
