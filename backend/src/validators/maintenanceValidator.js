import mongoose from 'mongoose';
import { AppError } from '../utils/AppError.js';

export const ALLOWED_MAINTENANCE_TYPES = [
  'Routine Service',
  'Oil Change',
  'Brake Overhaul',
  'Engine Diagnostics',
  'Tire Replacement',
  'Transmission Repair',
  'Electrical Inspection',
  'Emergency Repair',
  'Other'
];

export const ALLOWED_MAINTENANCE_STATUSES = [
  'Scheduled',
  'In Progress',
  'Completed',
  'Cancelled'
];

export const ALLOWED_MAINTENANCE_SORT_FIELDS = [
  'createdAt',
  'updatedAt',
  'startDate',
  'completionDate',
  'cost',
  'maintenanceType',
  'status'
];

export const ALLOWED_SORT_ORDERS = ['asc', 'desc'];

const ALLOWED_QUERY_PARAMS = [
  'search',
  'status',
  'vehicleId',
  'maintenanceType',
  'startDate',
  'endDate',
  'page',
  'limit',
  'sortBy',
  'sortOrder'
];

const CREATE_ALLOWED_FIELDS = [
  'vehicle',
  'maintenanceType',
  'description',
  'cost',
  'startDate',
  'status'
];

const UPDATE_ALLOWED_FIELDS = [
  'vehicle',
  'maintenanceType',
  'description',
  'cost',
  'startDate'
];

const COMPLETE_ALLOWED_FIELDS = ['cost', 'description'];
const CANCEL_ALLOWED_FIELDS = ['cancellationReason', 'cost', 'confirmSafeToReturn'];
const MAX_CANCELLATION_REASON_LENGTH = 500;
const MIN_CANCELLATION_REASON_LENGTH = 3;

const MAX_DESCRIPTION_LENGTH = 1000;
const MAX_SEARCH_LENGTH = 100;
const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;

const isPlainObject = (value) =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value);

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const parsePositiveInteger = (rawValue, fieldName) => {
  if (typeof rawValue !== 'string' || !/^\d+$/.test(rawValue.trim())) {
    throw new AppError(`${fieldName} must be a positive integer.`, 400, 'VALIDATION_ERROR');
  }
  const parsed = Number.parseInt(rawValue.trim(), 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new AppError(`${fieldName} must be a positive integer.`, 400, 'VALIDATION_ERROR');
  }
  return parsed;
};

const validateObjectId = (id, label = 'ID') => {
  if (
    typeof id !== 'string' ||
    !/^[a-fA-F0-9]{24}$/.test(id.trim()) ||
    !mongoose.Types.ObjectId.isValid(id.trim())
  ) {
    throw new AppError(`Invalid ${label} format.`, 400, 'INVALID_OBJECT_ID');
  }
  return id.trim();
};

const validateMaintenanceType = (value) => {
  if (typeof value !== 'string' || !ALLOWED_MAINTENANCE_TYPES.includes(value.trim())) {
    throw new AppError(
      `Invalid maintenanceType. Allowed values: ${ALLOWED_MAINTENANCE_TYPES.join(', ')}.`,
      400,
      'VALIDATION_ERROR'
    );
  }
  return value.trim();
};

const validateDescription = (value) => {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new AppError('Work order description is required.', 400, 'VALIDATION_ERROR');
  }
  const trimmed = value.trim();
  if (trimmed.length > MAX_DESCRIPTION_LENGTH) {
    throw new AppError(
      `Work order description cannot exceed ${MAX_DESCRIPTION_LENGTH} characters.`,
      400,
      'VALIDATION_ERROR'
    );
  }
  return trimmed;
};

const validateCost = (value) => {
  if (!isFiniteNumber(value) || value < 0) {
    throw new AppError(
      'Maintenance cost must be a finite non-negative number.',
      400,
      'VALIDATION_ERROR'
    );
  }
  return Number(value.toFixed(2));
};

const validateDateInput = (value, fieldName) => {
  if (typeof value !== 'string' && !(value instanceof Date)) {
    throw new AppError(`${fieldName} must be a valid ISO date string.`, 400, 'VALIDATION_ERROR');
  }
  if (typeof value === 'string' && value.trim().length === 0) {
    throw new AppError(`${fieldName} cannot be empty.`, 400, 'VALIDATION_ERROR');
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError(`${fieldName} must be a valid date.`, 400, 'VALIDATION_ERROR');
  }
  return parsed;
};

export const validateMaintenanceId = (id) => {
  return validateObjectId(id, 'maintenance log ID');
};

/**
 * Validate and normalize payload for creating a Scheduled maintenance record.
 */
export const validateCreateMaintenancePayload = (body) => {
  if (!isPlainObject(body)) {
    throw new AppError('Request body must be a valid JSON object.', 400, 'VALIDATION_ERROR');
  }

  const unexpectedFields = Object.keys(body).filter(
    (field) => !CREATE_ALLOWED_FIELDS.includes(field)
  );
  if (unexpectedFields.length > 0) {
    throw new AppError(
      `Unexpected or disallowed field(s) provided: ${unexpectedFields.join(', ')}.`,
      400,
      'INVALID_FIELDS'
    );
  }

  if (Object.prototype.hasOwnProperty.call(body, 'status') && body.status !== undefined) {
    if (typeof body.status !== 'string' || body.status.trim() !== 'Scheduled') {
      throw new AppError(
        'New maintenance records must start in Scheduled status.',
        400,
        'INVALID_INITIAL_STATUS'
      );
    }
  }

  const vehicle = validateObjectId(body.vehicle, 'vehicle ID');
  const maintenanceType = validateMaintenanceType(body.maintenanceType);
  const description = validateDescription(body.description);
  const cost = validateCost(body.cost);
  const startDate =
    body.startDate !== undefined
      ? validateDateInput(body.startDate, 'startDate')
      : new Date();

  return {
    vehicle,
    maintenanceType,
    description,
    cost,
    startDate,
    status: 'Scheduled'
  };
};

/**
 * Validate and normalize payload for updating a Scheduled maintenance record.
 */
export const validateUpdateMaintenancePayload = (body) => {
  if (!isPlainObject(body)) {
    throw new AppError('Request body must be a valid JSON object.', 400, 'VALIDATION_ERROR');
  }

  if (Object.prototype.hasOwnProperty.call(body, 'status')) {
    throw new AppError(
      'Maintenance lifecycle status cannot be changed through this endpoint.',
      400,
      'STATUS_CHANGE_NOT_ALLOWED'
    );
  }

  const keys = Object.keys(body);
  if (keys.length === 0) {
    throw new AppError(
      'At least one editable maintenance field must be provided for update.',
      400,
      'VALIDATION_ERROR'
    );
  }

  const unexpectedFields = keys.filter(
    (field) => !UPDATE_ALLOWED_FIELDS.includes(field)
  );
  if (unexpectedFields.length > 0) {
    throw new AppError(
      `Unexpected or non-editable field(s) provided: ${unexpectedFields.join(', ')}.`,
      400,
      'INVALID_FIELDS'
    );
  }

  const updates = {};

  if (Object.prototype.hasOwnProperty.call(body, 'vehicle')) {
    updates.vehicle = validateObjectId(body.vehicle, 'vehicle ID');
  }
  if (Object.prototype.hasOwnProperty.call(body, 'maintenanceType')) {
    updates.maintenanceType = validateMaintenanceType(body.maintenanceType);
  }
  if (Object.prototype.hasOwnProperty.call(body, 'description')) {
    updates.description = validateDescription(body.description);
  }
  if (Object.prototype.hasOwnProperty.call(body, 'cost')) {
    updates.cost = validateCost(body.cost);
  }
  if (Object.prototype.hasOwnProperty.call(body, 'startDate')) {
    updates.startDate = validateDateInput(body.startDate, 'startDate');
  }

  return updates;
};

/**
 * Validate and normalize query parameters for GET /api/maintenance.
 */
export const validateMaintenanceQueryParams = (query = {}) => {
  if (!isPlainObject(query)) {
    throw new AppError('Invalid query parameters.', 400, 'VALIDATION_ERROR');
  }

  const queryKeys = Object.keys(query);
  const unexpectedParams = queryKeys.filter((key) => !ALLOWED_QUERY_PARAMS.includes(key));
  if (unexpectedParams.length > 0) {
    throw new AppError(
      `Unsupported query parameter(s): ${unexpectedParams.join(', ')}.`,
      400,
      'INVALID_QUERY_PARAMETERS'
    );
  }

  for (const key of queryKeys) {
    if (query[key] !== undefined && typeof query[key] !== 'string') {
      throw new AppError(
        `Query parameter "${key}" must be a plain string value.`,
        400,
        'INVALID_QUERY_PARAMETERS'
      );
    }
  }

  let search = '';
  if (query.search !== undefined && query.search.trim() !== '') {
    const trimmed = query.search.trim();
    if (trimmed.length > MAX_SEARCH_LENGTH) {
      throw new AppError(
        `Search query cannot exceed ${MAX_SEARCH_LENGTH} characters.`,
        400,
        'VALIDATION_ERROR'
      );
    }
    search = escapeRegExp(trimmed);
  }

  let status;
  if (query.status !== undefined && query.status.trim() !== '') {
    const trimmedStatus = query.status.trim();
    if (!ALLOWED_MAINTENANCE_STATUSES.includes(trimmedStatus)) {
      throw new AppError(
        `Invalid status filter. Allowed values: ${ALLOWED_MAINTENANCE_STATUSES.join(', ')}.`,
        400,
        'VALIDATION_ERROR'
      );
    }
    status = trimmedStatus;
  }

  let vehicleId;
  if (query.vehicleId !== undefined && query.vehicleId.trim() !== '') {
    vehicleId = validateObjectId(query.vehicleId, 'vehicleId');
  }

  let maintenanceType;
  if (query.maintenanceType !== undefined && query.maintenanceType.trim() !== '') {
    maintenanceType = validateMaintenanceType(query.maintenanceType);
  }

  let startDate;
  if (query.startDate !== undefined && query.startDate.trim() !== '') {
    startDate = validateDateInput(query.startDate.trim(), 'startDate');
  }

  let endDate;
  if (query.endDate !== undefined && query.endDate.trim() !== '') {
    endDate = validateDateInput(query.endDate.trim(), 'endDate');
  }

  if (startDate && endDate && startDate.getTime() > endDate.getTime()) {
    throw new AppError(
      'startDate cannot be later than endDate.',
      400,
      'VALIDATION_ERROR'
    );
  }

  const page =
    query.page !== undefined && query.page.trim() !== ''
      ? parsePositiveInteger(query.page, 'page')
      : DEFAULT_PAGE;

  let limit = DEFAULT_LIMIT;
  if (query.limit !== undefined && query.limit.trim() !== '') {
    limit = parsePositiveInteger(query.limit, 'limit');
    if (limit > MAX_LIMIT) {
      throw new AppError(`limit cannot exceed ${MAX_LIMIT}.`, 400, 'VALIDATION_ERROR');
    }
  }

  let sortBy = 'createdAt';
  if (query.sortBy !== undefined && query.sortBy.trim() !== '') {
    const trimmedSortBy = query.sortBy.trim();
    if (!ALLOWED_MAINTENANCE_SORT_FIELDS.includes(trimmedSortBy)) {
      throw new AppError(
        `Invalid sortBy field. Allowed values: ${ALLOWED_MAINTENANCE_SORT_FIELDS.join(', ')}.`,
        400,
        'VALIDATION_ERROR'
      );
    }
    sortBy = trimmedSortBy;
  }

  let sortOrder = 'desc';
  if (query.sortOrder !== undefined && query.sortOrder.trim() !== '') {
    const normalizedOrder = query.sortOrder.trim().toLowerCase();
    if (!ALLOWED_SORT_ORDERS.includes(normalizedOrder)) {
      throw new AppError(
        `Invalid sortOrder. Allowed values: ${ALLOWED_SORT_ORDERS.join(', ')}.`,
        400,
        'VALIDATION_ERROR'
      );
    }
    sortOrder = normalizedOrder;
  }

  return {
    search,
    status,
    vehicleId,
    maintenanceType,
    startDate,
    endDate,
    page,
    limit,
    sortBy,
    sortOrder
  };
};

/**
 * Validate payload for PATCH /api/maintenance/:id/start.
 * Rejects arbitrary timestamps or status overrides.
 */
export const validateStartMaintenancePayload = (body = {}) => {
  if (!isPlainObject(body)) {
    throw new AppError('Request body must be a valid JSON object.', 400, 'VALIDATION_ERROR');
  }

  const keys = Object.keys(body);
  if (keys.length > 0) {
    throw new AppError(
      `Unexpected field(s) provided: ${keys.join(', ')}.`,
      400,
      'INVALID_FIELDS'
    );
  }

  return {};
};

/**
 * Validate payload for PATCH /api/maintenance/:id/complete.
 * Requires valid non-negative final maintenance cost; rejects arbitrary completionDate/status.
 */
export const validateCompleteMaintenancePayload = (body) => {
  if (!isPlainObject(body)) {
    throw new AppError('Request body must be a valid JSON object.', 400, 'VALIDATION_ERROR');
  }

  const unexpectedFields = Object.keys(body).filter(
    (field) => !COMPLETE_ALLOWED_FIELDS.includes(field)
  );
  if (unexpectedFields.length > 0) {
    throw new AppError(
      `Unexpected or disallowed field(s) provided: ${unexpectedFields.join(', ')}.`,
      400,
      'INVALID_FIELDS'
    );
  }

  const cost = validateCost(body.cost);
  const result = { cost };

  if (Object.prototype.hasOwnProperty.call(body, 'description') && body.description !== undefined) {
    result.description = validateDescription(body.description);
  }

  return result;
};

/**
 * Validate payload for PATCH /api/maintenance/:id/cancel.
 * Requires a meaningful cancellation reason and supports optional incurred cost & safe-return confirmation.
 */
export const validateCancelMaintenancePayload = (body) => {
  if (!isPlainObject(body)) {
    throw new AppError('Request body must be a valid JSON object.', 400, 'VALIDATION_ERROR');
  }

  const unexpectedFields = Object.keys(body).filter(
    (field) => !CANCEL_ALLOWED_FIELDS.includes(field)
  );
  if (unexpectedFields.length > 0) {
    throw new AppError(
      `Unexpected or disallowed field(s) provided: ${unexpectedFields.join(', ')}.`,
      400,
      'INVALID_FIELDS'
    );
  }

  if (typeof body.cancellationReason !== 'string' || body.cancellationReason.trim().length === 0) {
    throw new AppError('Cancellation reason is required.', 400, 'VALIDATION_ERROR');
  }

  const reason = body.cancellationReason.trim();
  if (reason.length < MIN_CANCELLATION_REASON_LENGTH) {
    throw new AppError(
      `Cancellation reason must be at least ${MIN_CANCELLATION_REASON_LENGTH} characters.`,
      400,
      'VALIDATION_ERROR'
    );
  }

  if (reason.length > MAX_CANCELLATION_REASON_LENGTH) {
    throw new AppError(
      `Cancellation reason cannot exceed ${MAX_CANCELLATION_REASON_LENGTH} characters.`,
      400,
      'VALIDATION_ERROR'
    );
  }

  const result = { cancellationReason: reason };

  if (Object.prototype.hasOwnProperty.call(body, 'cost') && body.cost !== undefined) {
    result.cost = validateCost(body.cost);
  }

  if (Object.prototype.hasOwnProperty.call(body, 'confirmSafeToReturn') && body.confirmSafeToReturn !== undefined) {
    if (typeof body.confirmSafeToReturn !== 'boolean') {
      throw new AppError(
        'confirmSafeToReturn must be a boolean value.',
        400,
        'VALIDATION_ERROR'
      );
    }
    result.confirmSafeToReturn = body.confirmSafeToReturn;
  }

  return result;
};
