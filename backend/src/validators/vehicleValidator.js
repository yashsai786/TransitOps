import mongoose from 'mongoose';
import { AppError } from '../utils/AppError.js';

export const ALLOWED_VEHICLE_TYPES = [
  'Truck',
  'Van',
  'Bus',
  'Trailer',
  'Semi-Trailer',
  'Tanker',
  'Pickup'
];

export const ALLOWED_VEHICLE_STATUSES = [
  'Available',
  'On Trip',
  'In Shop',
  'Retired'
];

export const ALLOWED_SORT_FIELDS = [
  'registrationNumber',
  'model',
  'maxLoadCapacity',
  'odometer',
  'acquisitionCost',
  'createdAt',
  'updatedAt'
];

export const ALLOWED_SORT_ORDERS = ['asc', 'desc'];

const ALLOWED_QUERY_PARAMS = [
  'search',
  'status',
  'type',
  'page',
  'limit',
  'sortBy',
  'sortOrder'
];

const MAX_SEARCH_LENGTH = 100;
const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;

const escapeRegExp = (value) => {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
};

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

const CREATE_ALLOWED_FIELDS = [
  'registrationNumber',
  'model',
  'type',
  'maxLoadCapacity',
  'odometer',
  'acquisitionCost',
  'status'
];

const UPDATE_ALLOWED_FIELDS = [
  'registrationNumber',
  'model',
  'type',
  'maxLoadCapacity',
  'odometer',
  'acquisitionCost'
];

const isPlainObject = (value) => {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
};

const isFiniteNumber = (value) => {
  return typeof value === 'number' && Number.isFinite(value);
};

/**
 * Validate MongoDB ObjectId route parameter.
 * @param {string} id
 * @returns {string}
 */
export const validateVehicleId = (id) => {
  if (typeof id !== 'string' || !/^[a-fA-F0-9]{24}$/.test(id) || !mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid vehicle ID format.', 400, 'INVALID_OBJECT_ID');
  }
  return id;
};

/**
 * Validate and normalize payload for creating a new vehicle.
 * Rejects unexpected fields and forbids non-Available initial statuses.
 * @param {Object} body
 * @returns {Object}
 */
export const validateCreateVehiclePayload = (body) => {
  if (!isPlainObject(body)) {
    throw new AppError('Request body must be a valid JSON object.', 400, 'VALIDATION_ERROR');
  }

  const unexpectedFields = Object.keys(body).filter(
    (field) => !CREATE_ALLOWED_FIELDS.includes(field)
  );
  if (unexpectedFields.length > 0) {
    throw new AppError(
      `Unexpected field(s) provided: ${unexpectedFields.join(', ')}.`,
      400,
      'INVALID_FIELDS'
    );
  }

  if (Object.prototype.hasOwnProperty.call(body, 'status') && body.status !== undefined) {
    if (typeof body.status !== 'string' || body.status.trim() !== 'Available') {
      throw new AppError(
        'New vehicles must start with Available status and cannot be created as On Trip, In Shop, or Retired.',
        400,
        'INVALID_INITIAL_STATUS'
      );
    }
  }

  const {
    registrationNumber,
    model,
    type,
    maxLoadCapacity,
    odometer,
    acquisitionCost
  } = body;

  if (typeof registrationNumber !== 'string' || registrationNumber.trim().length === 0) {
    throw new AppError('Vehicle registration number is required.', 400, 'VALIDATION_ERROR');
  }

  if (typeof model !== 'string' || model.trim().length === 0) {
    throw new AppError('Vehicle model is required.', 400, 'VALIDATION_ERROR');
  }

  if (typeof type !== 'string' || !ALLOWED_VEHICLE_TYPES.includes(type.trim())) {
    throw new AppError(
      `Vehicle type must be one of: ${ALLOWED_VEHICLE_TYPES.join(', ')}.`,
      400,
      'VALIDATION_ERROR'
    );
  }

  if (!isFiniteNumber(maxLoadCapacity) || maxLoadCapacity <= 0) {
    throw new AppError(
      'Maximum load capacity must be a positive number.',
      400,
      'VALIDATION_ERROR'
    );
  }

  if (odometer !== undefined && (!isFiniteNumber(odometer) || odometer < 0)) {
    throw new AppError(
      'Odometer reading must be a non-negative number.',
      400,
      'VALIDATION_ERROR'
    );
  }

  if (!isFiniteNumber(acquisitionCost) || acquisitionCost < 0) {
    throw new AppError(
      'Acquisition cost must be a non-negative number.',
      400,
      'VALIDATION_ERROR'
    );
  }

  return {
    registrationNumber: registrationNumber.trim().toUpperCase(),
    model: model.trim(),
    type: type.trim(),
    maxLoadCapacity,
    odometer: odometer !== undefined ? odometer : 0,
    acquisitionCost,
    status: 'Available'
  };
};

/**
 * Validate and normalize payload for updating editable vehicle properties.
 * Rejects direct status updates and unexpected fields.
 * @param {Object} body
 * @returns {Object}
 */
export const validateUpdateVehiclePayload = (body) => {
  if (!isPlainObject(body)) {
    throw new AppError('Request body must be a valid JSON object.', 400, 'VALIDATION_ERROR');
  }

  if (Object.prototype.hasOwnProperty.call(body, 'status')) {
    throw new AppError(
      'Vehicle status cannot be modified directly through this endpoint.',
      400,
      'STATUS_CHANGE_NOT_ALLOWED'
    );
  }

  const keys = Object.keys(body);
  if (keys.length === 0) {
    throw new AppError(
      'At least one editable vehicle field must be provided for update.',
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

  if (Object.prototype.hasOwnProperty.call(body, 'registrationNumber')) {
    if (typeof body.registrationNumber !== 'string' || body.registrationNumber.trim().length === 0) {
      throw new AppError('Vehicle registration number must be a non-empty string.', 400, 'VALIDATION_ERROR');
    }
    updates.registrationNumber = body.registrationNumber.trim().toUpperCase();
  }

  if (Object.prototype.hasOwnProperty.call(body, 'model')) {
    if (typeof body.model !== 'string' || body.model.trim().length === 0) {
      throw new AppError('Vehicle model must be a non-empty string.', 400, 'VALIDATION_ERROR');
    }
    updates.model = body.model.trim();
  }

  if (Object.prototype.hasOwnProperty.call(body, 'type')) {
    if (typeof body.type !== 'string' || !ALLOWED_VEHICLE_TYPES.includes(body.type.trim())) {
      throw new AppError(
        `Vehicle type must be one of: ${ALLOWED_VEHICLE_TYPES.join(', ')}.`,
        400,
        'VALIDATION_ERROR'
      );
    }
    updates.type = body.type.trim();
  }

  if (Object.prototype.hasOwnProperty.call(body, 'maxLoadCapacity')) {
    if (!isFiniteNumber(body.maxLoadCapacity) || body.maxLoadCapacity <= 0) {
      throw new AppError(
        'Maximum load capacity must be a positive number.',
        400,
        'VALIDATION_ERROR'
      );
    }
    updates.maxLoadCapacity = body.maxLoadCapacity;
  }

  if (Object.prototype.hasOwnProperty.call(body, 'odometer')) {
    if (!isFiniteNumber(body.odometer) || body.odometer < 0) {
      throw new AppError(
        'Odometer reading must be a non-negative number.',
        400,
        'VALIDATION_ERROR'
      );
    }
    updates.odometer = body.odometer;
  }

  if (Object.prototype.hasOwnProperty.call(body, 'acquisitionCost')) {
    if (!isFiniteNumber(body.acquisitionCost) || body.acquisitionCost < 0) {
      throw new AppError(
        'Acquisition cost must be a non-negative number.',
        400,
        'VALIDATION_ERROR'
      );
    }
    updates.acquisitionCost = body.acquisitionCost;
  }

  return updates;
};

/**
 * Validate and normalize query parameters for GET /api/vehicles.
 * Prevents NoSQL operator injection, regex injection, and invalid filter/sort/pagination values.
 * @param {Object} query
 * @returns {Object}
 */
export const validateVehicleQueryParams = (query = {}) => {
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

  // Reject object/array query values (e.g., ?status[$ne]=Available) to block operator injection
  for (const key of queryKeys) {
    if (query[key] !== undefined && typeof query[key] !== 'string') {
      throw new AppError(
        `Query parameter "${key}" must be a plain string value.`,
        400,
        'INVALID_QUERY_PARAMETERS'
      );
    }
  }

  const options = {
    page: DEFAULT_PAGE,
    limit: DEFAULT_LIMIT,
    sortBy: 'createdAt',
    sortOrder: 'desc'
  };

  if (query.search !== undefined) {
    const trimmedSearch = query.search.trim();
    if (trimmedSearch.length > MAX_SEARCH_LENGTH) {
      throw new AppError(
        `Search query cannot exceed ${MAX_SEARCH_LENGTH} characters.`,
        400,
        'VALIDATION_ERROR'
      );
    }
    if (trimmedSearch.length > 0) {
      options.search = escapeRegExp(trimmedSearch);
    }
  }

  if (query.status !== undefined && query.status.trim() !== '') {
    const trimmedStatus = query.status.trim();
    if (!ALLOWED_VEHICLE_STATUSES.includes(trimmedStatus)) {
      throw new AppError(
        `Status filter must be one of: ${ALLOWED_VEHICLE_STATUSES.join(', ')}.`,
        400,
        'VALIDATION_ERROR'
      );
    }
    options.status = trimmedStatus;
  }

  if (query.type !== undefined && query.type.trim() !== '') {
    const trimmedType = query.type.trim();
    if (!ALLOWED_VEHICLE_TYPES.includes(trimmedType)) {
      throw new AppError(
        `Vehicle type filter must be one of: ${ALLOWED_VEHICLE_TYPES.join(', ')}.`,
        400,
        'VALIDATION_ERROR'
      );
    }
    options.type = trimmedType;
  }

  if (query.sortBy !== undefined && query.sortBy.trim() !== '') {
    const trimmedSortBy = query.sortBy.trim();
    if (!ALLOWED_SORT_FIELDS.includes(trimmedSortBy)) {
      throw new AppError(
        `sortBy must be one of: ${ALLOWED_SORT_FIELDS.join(', ')}.`,
        400,
        'VALIDATION_ERROR'
      );
    }
    options.sortBy = trimmedSortBy;
  }

  if (query.sortOrder !== undefined && query.sortOrder.trim() !== '') {
    const normalizedOrder = query.sortOrder.trim().toLowerCase();
    if (!ALLOWED_SORT_ORDERS.includes(normalizedOrder)) {
      throw new AppError(
        `sortOrder must be one of: ${ALLOWED_SORT_ORDERS.join(', ')}.`,
        400,
        'VALIDATION_ERROR'
      );
    }
    options.sortOrder = normalizedOrder;
  }

  if (query.page !== undefined && query.page.trim() !== '') {
    options.page = parsePositiveInteger(query.page, 'page');
  }

  if (query.limit !== undefined && query.limit.trim() !== '') {
    const parsedLimit = parsePositiveInteger(query.limit, 'limit');
    if (parsedLimit > MAX_LIMIT) {
      throw new AppError(
        `limit cannot exceed ${MAX_LIMIT}.`,
        400,
        'VALIDATION_ERROR'
      );
    }
    options.limit = parsedLimit;
  }

  return options;
};
