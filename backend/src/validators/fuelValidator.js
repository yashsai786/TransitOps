import mongoose from 'mongoose';
import { AppError } from '../utils/AppError.js';

export const ALLOWED_FUEL_SORT_FIELDS = [
  'createdAt',
  'updatedAt',
  'date',
  'cost',
  'liters'
];

export const ALLOWED_SORT_ORDERS = ['asc', 'desc'];

const ALLOWED_QUERY_PARAMS = [
  'search',
  'vehicleId',
  'tripId',
  'startDate',
  'endDate',
  'page',
  'limit',
  'sortBy',
  'sortOrder'
];

const MUTATION_ALLOWED_FIELDS = [
  'vehicle',
  'trip',
  'liters',
  'cost',
  'date'
];

const MAX_SEARCH_LENGTH = 100;
const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;
const CLOCK_SKEW_TOLERANCE_MS = 60 * 1000;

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

const validateLiters = (value) => {
  if (!isFiniteNumber(value) || value < 0.01) {
    throw new AppError(
      'Fuel quantity (liters) must be a finite number of at least 0.01 L.',
      400,
      'VALIDATION_ERROR'
    );
  }
  return Math.round(value * 100) / 100;
};

/**
 * Monetary precision policy: INR rounded to 2 decimal places via integer paise arithmetic.
 */
const validateFuelCost = (value) => {
  if (!isFiniteNumber(value) || value < 0) {
    throw new AppError(
      'Fuel purchase cost must be a finite non-negative number (INR).',
      400,
      'VALIDATION_ERROR'
    );
  }
  return Math.round(value * 100) / 100;
};

const ISO_DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_UTC_POSITIVE_OFFSET_MS = 14 * 60 * 60 * 1000;

const validatePurchaseDate = (value) => {
  if (typeof value !== 'string' && !(value instanceof Date)) {
    throw new AppError('Purchase date must be a valid ISO date string.', 400, 'VALIDATION_ERROR');
  }
  if (typeof value === 'string' && value.trim().length === 0) {
    throw new AppError('Purchase date cannot be empty.', 400, 'VALIDATION_ERROR');
  }

  if (typeof value === 'string' && ISO_DATE_ONLY_REGEX.test(value.trim())) {
    const trimmed = value.trim();
    const parsed = new Date(`${trimmed}T00:00:00.000Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== trimmed) {
      throw new AppError('Purchase date must be a valid calendar date.', 400, 'VALIDATION_ERROR');
    }
    const maxLocalTodayUtc = new Date(Date.now() + MAX_UTC_POSITIVE_OFFSET_MS).toISOString().slice(0, 10);
    if (trimmed > maxLocalTodayUtc) {
      throw new AppError(
        'Future-dated actual fuel purchases are not permitted.',
        400,
        'FUTURE_DATE_NOT_ALLOWED'
      );
    }
    return parsed;
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError('Purchase date must be a valid date.', 400, 'VALIDATION_ERROR');
  }
  if (parsed.getTime() > Date.now() + CLOCK_SKEW_TOLERANCE_MS) {
    throw new AppError(
      'Future-dated actual fuel purchases are not permitted.',
      400,
      'FUTURE_DATE_NOT_ALLOWED'
    );
  }
  return parsed;
};

const validateQueryDate = (value, fieldName) => {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new AppError(`${fieldName} must be a valid date string.`, 400, 'VALIDATION_ERROR');
  }
  const parsed = new Date(value.trim());
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError(`${fieldName} must be a valid date.`, 400, 'VALIDATION_ERROR');
  }
  return parsed;
};

export const validateFuelLogId = (id) => validateObjectId(id, 'fuel log ID');

export const validateIdempotencyKey = (rawHeader) => {
  if (rawHeader === undefined || rawHeader === null) {
    return undefined;
  }
  if (typeof rawHeader !== 'string') {
    throw new AppError('Idempotency-Key header must be a string.', 400, 'VALIDATION_ERROR');
  }
  const trimmed = rawHeader.trim();
  if (trimmed.length === 0) {
    return undefined;
  }
  if (trimmed.length > 128) {
    throw new AppError(
      'Idempotency-Key header cannot exceed 128 characters.',
      400,
      'VALIDATION_ERROR'
    );
  }
  return trimmed;
};

/**
 * Validate and normalize payload for POST /api/fuel.
 */
export const validateCreateFuelPayload = (body) => {
  if (!isPlainObject(body)) {
    throw new AppError('Request body must be a valid JSON object.', 400, 'VALIDATION_ERROR');
  }

  const unexpectedFields = Object.keys(body).filter(
    (field) => !MUTATION_ALLOWED_FIELDS.includes(field)
  );
  if (unexpectedFields.length > 0) {
    throw new AppError(
      `Unexpected or disallowed field(s) provided: ${unexpectedFields.join(', ')}.`,
      400,
      'INVALID_FIELDS'
    );
  }

  const vehicle = validateObjectId(body.vehicle, 'vehicle ID');
  let trip = null;
  if (body.trip !== undefined && body.trip !== null && body.trip !== '') {
    trip = validateObjectId(body.trip, 'trip ID');
  }

  const liters = validateLiters(body.liters);
  const cost = validateFuelCost(body.cost);
  const date = body.date !== undefined ? validatePurchaseDate(body.date) : new Date();

  return {
    vehicle,
    trip,
    liters,
    cost,
    date
  };
};

/**
 * Validate and normalize payload for PUT /api/fuel/:id.
 */
export const validateUpdateFuelPayload = (body) => {
  if (!isPlainObject(body)) {
    throw new AppError('Request body must be a valid JSON object.', 400, 'VALIDATION_ERROR');
  }

  const keys = Object.keys(body);
  if (keys.length === 0) {
    throw new AppError(
      'At least one editable fuel log field must be provided for update.',
      400,
      'VALIDATION_ERROR'
    );
  }

  const unexpectedFields = keys.filter((field) => !MUTATION_ALLOWED_FIELDS.includes(field));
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
  if (Object.prototype.hasOwnProperty.call(body, 'trip')) {
    updates.trip =
      body.trip === null || body.trip === ''
        ? null
        : validateObjectId(body.trip, 'trip ID');
  }
  if (Object.prototype.hasOwnProperty.call(body, 'liters')) {
    updates.liters = validateLiters(body.liters);
  }
  if (Object.prototype.hasOwnProperty.call(body, 'cost')) {
    updates.cost = validateFuelCost(body.cost);
  }
  if (Object.prototype.hasOwnProperty.call(body, 'date')) {
    updates.date = validatePurchaseDate(body.date);
  }

  return updates;
};

/**
 * Validate and normalize query parameters for GET /api/fuel.
 */
export const validateFuelQueryParams = (query = {}) => {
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

  let vehicleId;
  if (query.vehicleId !== undefined && query.vehicleId.trim() !== '') {
    vehicleId = validateObjectId(query.vehicleId, 'vehicleId');
  }

  let tripId;
  if (query.tripId !== undefined && query.tripId.trim() !== '') {
    tripId = validateObjectId(query.tripId, 'tripId');
  }

  let startDate;
  if (query.startDate !== undefined && query.startDate.trim() !== '') {
    startDate = validateQueryDate(query.startDate, 'startDate');
  }

  let endDate;
  if (query.endDate !== undefined && query.endDate.trim() !== '') {
    endDate = validateQueryDate(query.endDate, 'endDate');
  }

  if (startDate && endDate && startDate.getTime() > endDate.getTime()) {
    throw new AppError('startDate cannot be later than endDate.', 400, 'VALIDATION_ERROR');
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

  let sortBy = 'date';
  if (query.sortBy !== undefined && query.sortBy.trim() !== '') {
    const trimmedSortBy = query.sortBy.trim();
    if (!ALLOWED_FUEL_SORT_FIELDS.includes(trimmedSortBy)) {
      throw new AppError(
        `Invalid sortBy field. Allowed values: ${ALLOWED_FUEL_SORT_FIELDS.join(', ')}.`,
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
    vehicleId,
    tripId,
    startDate,
    endDate,
    page,
    limit,
    sortBy,
    sortOrder
  };
};
