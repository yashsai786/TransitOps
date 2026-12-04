import mongoose from 'mongoose';
import { AppError } from '../utils/AppError.js';

export const MANUAL_EXPENSE_CATEGORIES = [
  'Toll',
  'Insurance',
  'Permit',
  'Parking',
  'Fine',
  'Other'
];

export const ALL_EXPENSE_CATEGORIES = [
  'Toll',
  'Fuel',
  'Maintenance',
  'Insurance',
  'Permit',
  'Parking',
  'Fine',
  'Other'
];

export const ALLOWED_SOURCE_TYPES = ['Manual', 'Maintenance'];

export const ALLOWED_EXPENSE_SORT_FIELDS = [
  'createdAt',
  'updatedAt',
  'date',
  'amount',
  'category'
];

export const ALLOWED_SORT_ORDERS = ['asc', 'desc'];

const ALLOWED_QUERY_PARAMS = [
  'search',
  'category',
  'vehicleId',
  'tripId',
  'sourceType',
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
  'category',
  'amount',
  'description',
  'date'
];

const MAX_DESCRIPTION_LENGTH = 500;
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

const validateManualCategory = (value) => {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new AppError('Expense category is required.', 400, 'VALIDATION_ERROR');
  }
  const trimmed = value.trim();

  if (trimmed === 'Fuel') {
    throw new AppError(
      'Fuel purchases are owned by the Fuel Tracking module. Record fuel expenditure via POST /api/fuel instead.',
      400,
      'CATEGORY_OWNED_BY_FUEL_MODULE'
    );
  }

  if (trimmed === 'Maintenance') {
    throw new AppError(
      'Maintenance expenses are owned by Maintenance Management and synchronized automatically. Record service costs via /api/maintenance instead.',
      400,
      'CATEGORY_OWNED_BY_MAINTENANCE_MODULE'
    );
  }

  if (!MANUAL_EXPENSE_CATEGORIES.includes(trimmed)) {
    throw new AppError(
      `Invalid expense category. Allowed manual categories: ${MANUAL_EXPENSE_CATEGORIES.join(', ')}.`,
      400,
      'VALIDATION_ERROR'
    );
  }

  return trimmed;
};

const validateDescription = (value) => {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new AppError('Expense description is required.', 400, 'VALIDATION_ERROR');
  }
  const trimmed = value.trim();
  if (trimmed.length > MAX_DESCRIPTION_LENGTH) {
    throw new AppError(
      `Expense description cannot exceed ${MAX_DESCRIPTION_LENGTH} characters.`,
      400,
      'VALIDATION_ERROR'
    );
  }
  return trimmed;
};

/**
 * Monetary precision policy: positive finite INR rounded to 2 decimal places.
 */
const validateAmount = (value) => {
  if (!isFiniteNumber(value) || value <= 0) {
    throw new AppError(
      'Expense amount must be a positive finite number (INR).',
      400,
      'VALIDATION_ERROR'
    );
  }
  const rounded = Math.round(value * 100) / 100;
  if (rounded <= 0) {
    throw new AppError(
      'Expense amount must be at least 0.01 INR.',
      400,
      'VALIDATION_ERROR'
    );
  }
  return rounded;
};

const ISO_DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_UTC_POSITIVE_OFFSET_MS = 14 * 60 * 60 * 1000;

const validateExpenseDate = (value) => {
  if (typeof value !== 'string' && !(value instanceof Date)) {
    throw new AppError('Expense date must be a valid ISO date string.', 400, 'VALIDATION_ERROR');
  }
  if (typeof value === 'string' && value.trim().length === 0) {
    throw new AppError('Expense date cannot be empty.', 400, 'VALIDATION_ERROR');
  }

  if (typeof value === 'string' && ISO_DATE_ONLY_REGEX.test(value.trim())) {
    const trimmed = value.trim();
    const parsed = new Date(`${trimmed}T00:00:00.000Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== trimmed) {
      throw new AppError('Expense date must be a valid calendar date.', 400, 'VALIDATION_ERROR');
    }
    const maxLocalTodayUtc = new Date(Date.now() + MAX_UTC_POSITIVE_OFFSET_MS).toISOString().slice(0, 10);
    if (trimmed > maxLocalTodayUtc) {
      throw new AppError(
        'Future-dated actual expenses are not permitted.',
        400,
        'FUTURE_DATE_NOT_ALLOWED'
      );
    }
    return parsed;
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError('Expense date must be a valid date.', 400, 'VALIDATION_ERROR');
  }
  if (parsed.getTime() > Date.now() + CLOCK_SKEW_TOLERANCE_MS) {
    throw new AppError(
      'Future-dated actual expenses are not permitted.',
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

export const validateExpenseId = (id) => validateObjectId(id, 'expense ID');

/**
 * Validate and normalize payload for POST /api/expenses (manual operational expenses).
 */
export const validateCreateExpensePayload = (body) => {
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

  const category = validateManualCategory(body.category);
  const amount = validateAmount(body.amount);
  const description = validateDescription(body.description);
  const date = body.date !== undefined ? validateExpenseDate(body.date) : new Date();

  return {
    vehicle,
    trip,
    category,
    amount,
    description,
    date
  };
};

/**
 * Validate and normalize payload for PUT /api/expenses/:id.
 */
export const validateUpdateExpensePayload = (body) => {
  if (!isPlainObject(body)) {
    throw new AppError('Request body must be a valid JSON object.', 400, 'VALIDATION_ERROR');
  }

  const keys = Object.keys(body);
  if (keys.length === 0) {
    throw new AppError(
      'At least one editable expense field must be provided for update.',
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
  if (Object.prototype.hasOwnProperty.call(body, 'category')) {
    updates.category = validateManualCategory(body.category);
  }
  if (Object.prototype.hasOwnProperty.call(body, 'amount')) {
    updates.amount = validateAmount(body.amount);
  }
  if (Object.prototype.hasOwnProperty.call(body, 'description')) {
    updates.description = validateDescription(body.description);
  }
  if (Object.prototype.hasOwnProperty.call(body, 'date')) {
    updates.date = validateExpenseDate(body.date);
  }

  return updates;
};

/**
 * Validate and normalize query parameters for GET /api/expenses.
 */
export const validateExpenseQueryParams = (query = {}) => {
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

  let category;
  if (query.category !== undefined && query.category.trim() !== '') {
    const trimmedCategory = query.category.trim();
    if (!ALL_EXPENSE_CATEGORIES.includes(trimmedCategory)) {
      throw new AppError(
        `Invalid category filter. Allowed values: ${ALL_EXPENSE_CATEGORIES.join(', ')}.`,
        400,
        'VALIDATION_ERROR'
      );
    }
    category = trimmedCategory;
  }

  let sourceType;
  if (query.sourceType !== undefined && query.sourceType.trim() !== '') {
    const trimmedSource = query.sourceType.trim();
    if (!ALLOWED_SOURCE_TYPES.includes(trimmedSource)) {
      throw new AppError(
        `Invalid sourceType filter. Allowed values: ${ALLOWED_SOURCE_TYPES.join(', ')}.`,
        400,
        'VALIDATION_ERROR'
      );
    }
    sourceType = trimmedSource;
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
    if (!ALLOWED_EXPENSE_SORT_FIELDS.includes(trimmedSortBy)) {
      throw new AppError(
        `Invalid sortBy field. Allowed values: ${ALLOWED_EXPENSE_SORT_FIELDS.join(', ')}.`,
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
    category,
    sourceType,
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
