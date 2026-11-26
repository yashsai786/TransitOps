import mongoose from 'mongoose';
import { AppError } from '../utils/AppError.js';
import { ALLOWED_VEHICLE_TYPES } from './vehicleValidator.js';
import { validateLicenseCategory } from './driverValidator.js';

export const ALLOWED_TRIP_STATUSES = [
  'Draft',
  'Dispatched',
  'Completed',
  'Cancelled'
];

export const ALLOWED_TRIP_SORT_FIELDS = [
  'createdAt',
  'updatedAt',
  'source',
  'destination',
  'cargoWeight',
  'plannedDistance',
  'status'
];

export const ALLOWED_SORT_ORDERS = ['asc', 'desc'];

const ALLOWED_QUERY_PARAMS = [
  'search',
  'status',
  'vehicleId',
  'driverId',
  'page',
  'limit',
  'sortBy',
  'sortOrder'
];

const CREATE_ALLOWED_FIELDS = [
  'source',
  'destination',
  'sourceCoordinates',
  'destinationCoordinates',
  'vehicle',
  'driver',
  'cargoWeight',
  'plannedDistance',
  'status'
];

const UPDATE_ALLOWED_FIELDS = [
  'source',
  'destination',
  'sourceCoordinates',
  'destinationCoordinates',
  'vehicle',
  'driver',
  'cargoWeight',
  'plannedDistance'
];

const MAX_LOCATION_LENGTH = 200;
const MAX_SEARCH_LENGTH = 100;
const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;

const isPlainObject = (value) => {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
};

const isFiniteNumber = (value) => {
  return typeof value === 'number' && Number.isFinite(value);
};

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

const validateLocation = (value, fieldName) => {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new AppError(`${fieldName} is required.`, 400, 'VALIDATION_ERROR');
  }
  const trimmed = value.trim();
  if (trimmed.length > MAX_LOCATION_LENGTH) {
    throw new AppError(
      `${fieldName} cannot exceed ${MAX_LOCATION_LENGTH} characters.`,
      400,
      'VALIDATION_ERROR'
    );
  }
  return trimmed;
};

const validateCargoWeight = (value) => {
  if (!isFiniteNumber(value) || value <= 0) {
    throw new AppError(
      'Cargo weight must be a finite positive number (greater than 0 kg).',
      400,
      'VALIDATION_ERROR'
    );
  }
  return value;
};

const validatePlannedDistance = (value) => {
  if (!isFiniteNumber(value) || value < 0) {
    throw new AppError(
      'Planned distance must be a finite non-negative number.',
      400,
      'VALIDATION_ERROR'
    );
  }
  return value;
};

/**
 * Normalize either { latitude, longitude } or GeoJSON { type: 'Point', coordinates: [lng, lat] }
 * into { latitude, longitude }. Returns null only when allowNull is true and value is null.
 */
const validateCoordinateInput = (value, fieldName, { allowNull = false } = {}) => {
  if (value === null && allowNull) {
    return null;
  }

  if (!isPlainObject(value)) {
    throw new AppError(
      `${fieldName} must be an object with latitude and longitude or a GeoJSON Point.`,
      400,
      'INVALID_COORDINATES'
    );
  }

  let latitude;
  let longitude;

  if (value.type === 'Point' && Array.isArray(value.coordinates) && value.coordinates.length === 2) {
    [longitude, latitude] = value.coordinates;
  } else {
    latitude = value.latitude;
    longitude = value.longitude;
  }

  if (
    !isFiniteNumber(latitude) ||
    !isFiniteNumber(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    throw new AppError(
      `${fieldName} must contain valid latitude [-90, 90] and longitude [-180, 180].`,
      400,
      'INVALID_COORDINATES'
    );
  }

  return { latitude, longitude };
};

const validateCoordinatePairInputs = (sourceRaw, destinationRaw, { allowNull = false } = {}) => {
  const hasSource = sourceRaw !== undefined;
  const hasDestination = destinationRaw !== undefined;

  if (!hasSource && !hasDestination) {
    return {};
  }

  if (hasSource !== hasDestination) {
    throw new AppError(
      'Both sourceCoordinates and destinationCoordinates must be provided together.',
      400,
      'INVALID_COORDINATES'
    );
  }

  const sourceCoordinates = validateCoordinateInput(sourceRaw, 'sourceCoordinates', { allowNull });
  const destinationCoordinates = validateCoordinateInput(destinationRaw, 'destinationCoordinates', {
    allowNull
  });

  if (sourceCoordinates === null && destinationCoordinates === null) {
    return { sourceCoordinates: null, destinationCoordinates: null };
  }

  if (sourceCoordinates === null || destinationCoordinates === null) {
    throw new AppError(
      'sourceCoordinates and destinationCoordinates must both be valid or both be null.',
      400,
      'INVALID_COORDINATES'
    );
  }

  if (
    Math.abs(sourceCoordinates.latitude - destinationCoordinates.latitude) < 1e-6 &&
    Math.abs(sourceCoordinates.longitude - destinationCoordinates.longitude) < 1e-6
  ) {
    throw new AppError(
      'Source and destination coordinates cannot be identical.',
      400,
      'IDENTICAL_COORDINATES'
    );
  }

  return { sourceCoordinates, destinationCoordinates };
};

/**
 * Validate MongoDB ObjectId route parameter for trips.
 * @param {string} id
 * @returns {string}
 */
export const validateTripId = (id) => {
  return validateObjectId(id, 'trip ID');
};

/**
 * Validate and normalize payload for creating a Draft trip.
 * Rejects non-Draft initial status, arbitrary finalOdometer/fuelConsumed inputs, and unexpected fields.
 * @param {Object} body
 * @returns {Object}
 */
export const validateCreateTripPayload = (body) => {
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
    if (typeof body.status !== 'string' || body.status.trim() !== 'Draft') {
      throw new AppError(
        'New trips must begin with Draft status and cannot be created as Dispatched, Completed, or Cancelled.',
        400,
        'INVALID_INITIAL_STATUS'
      );
    }
  }

  const source = validateLocation(body.source, 'Source location');
  const destination = validateLocation(body.destination, 'Destination location');
  const vehicle = validateObjectId(body.vehicle, 'vehicle ID');
  const driver = validateObjectId(body.driver, 'driver ID');
  const cargoWeight = validateCargoWeight(body.cargoWeight);
  const hasPlannedDistance = body.plannedDistance !== undefined;
  const plannedDistance = hasPlannedDistance
    ? validatePlannedDistance(body.plannedDistance)
    : undefined;
  const { sourceCoordinates, destinationCoordinates } = validateCoordinatePairInputs(
    body.sourceCoordinates,
    body.destinationCoordinates
  );

  return {
    source,
    destination,
    ...(sourceCoordinates ? { sourceCoordinates, destinationCoordinates } : {}),
    vehicle,
    driver,
    cargoWeight,
    ...(hasPlannedDistance ? { plannedDistance } : {}),
    status: 'Draft'
  };
};

/**
 * Validate and normalize payload for updating a Draft trip.
 * Rejects direct status changes, finalOdometer/fuelConsumed edits, and unexpected fields.
 * @param {Object} body
 * @returns {Object}
 */
export const validateUpdateTripPayload = (body) => {
  if (!isPlainObject(body)) {
    throw new AppError('Request body must be a valid JSON object.', 400, 'VALIDATION_ERROR');
  }

  if (Object.prototype.hasOwnProperty.call(body, 'status')) {
    throw new AppError(
      'Trip lifecycle status cannot be changed directly through this endpoint.',
      400,
      'STATUS_CHANGE_NOT_ALLOWED'
    );
  }

  const keys = Object.keys(body);
  if (keys.length === 0) {
    throw new AppError(
      'At least one editable trip field must be provided for update.',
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

  if (Object.prototype.hasOwnProperty.call(body, 'source')) {
    updates.source = validateLocation(body.source, 'Source location');
  }
  if (Object.prototype.hasOwnProperty.call(body, 'destination')) {
    updates.destination = validateLocation(body.destination, 'Destination location');
  }
  if (Object.prototype.hasOwnProperty.call(body, 'vehicle')) {
    updates.vehicle = validateObjectId(body.vehicle, 'vehicle ID');
  }
  if (Object.prototype.hasOwnProperty.call(body, 'driver')) {
    updates.driver = validateObjectId(body.driver, 'driver ID');
  }
  if (Object.prototype.hasOwnProperty.call(body, 'cargoWeight')) {
    updates.cargoWeight = validateCargoWeight(body.cargoWeight);
  }
  if (Object.prototype.hasOwnProperty.call(body, 'plannedDistance')) {
    updates.plannedDistance = validatePlannedDistance(body.plannedDistance);
  }

  const coordinateUpdates = validateCoordinatePairInputs(
    body.sourceCoordinates,
    body.destinationCoordinates,
    { allowNull: true }
  );
  Object.assign(updates, coordinateUpdates);

  return updates;
};

/**
 * Validate and normalize query parameters for GET /api/trips.
 * Blocks operator injection, regex injection, and invalid filters/pagination/sort fields.
 * @param {Object} query
 * @returns {Object}
 */
export const validateTripQueryParams = (query = {}) => {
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
    if (!ALLOWED_TRIP_STATUSES.includes(trimmedStatus)) {
      throw new AppError(
        `Status filter must be one of: ${ALLOWED_TRIP_STATUSES.join(', ')}.`,
        400,
        'VALIDATION_ERROR'
      );
    }
    options.status = trimmedStatus;
  }

  if (query.vehicleId !== undefined && query.vehicleId.trim() !== '') {
    options.vehicleId = validateObjectId(query.vehicleId, 'vehicleId');
  }

  if (query.driverId !== undefined && query.driverId.trim() !== '') {
    options.driverId = validateObjectId(query.driverId, 'driverId');
  }

  if (query.sortBy !== undefined && query.sortBy.trim() !== '') {
    const trimmedSortBy = query.sortBy.trim();
    if (!ALLOWED_TRIP_SORT_FIELDS.includes(trimmedSortBy)) {
      throw new AppError(
        `sortBy must be one of: ${ALLOWED_TRIP_SORT_FIELDS.join(', ')}.`,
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

const ELIGIBLE_VEHICLES_QUERY_PARAMS = ['cargoWeight', 'type', 'search', 'page', 'limit'];
const ELIGIBLE_DRIVERS_QUERY_PARAMS = ['search', 'licenseCategory', 'page', 'limit'];

const validateCommonLookupParams = (query, allowedParams) => {
  if (!isPlainObject(query)) {
    throw new AppError('Invalid query parameters.', 400, 'VALIDATION_ERROR');
  }

  const queryKeys = Object.keys(query);
  const unexpectedParams = queryKeys.filter((key) => !allowedParams.includes(key));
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

  const options = {
    page: DEFAULT_PAGE,
    limit: DEFAULT_LIMIT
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

  if (query.page !== undefined && query.page.trim() !== '') {
    options.page = parsePositiveInteger(query.page, 'page');
  }

  if (query.limit !== undefined && query.limit.trim() !== '') {
    const parsedLimit = parsePositiveInteger(query.limit, 'limit');
    if (parsedLimit > MAX_LIMIT) {
      throw new AppError(`limit cannot exceed ${MAX_LIMIT}.`, 400, 'VALIDATION_ERROR');
    }
    options.limit = parsedLimit;
  }

  return options;
};

/**
 * Validate query parameters for GET /api/trips/eligible-vehicles.
 * @param {Object} query
 * @returns {Object}
 */
export const validateEligibleVehiclesQueryParams = (query = {}) => {
  const options = validateCommonLookupParams(query, ELIGIBLE_VEHICLES_QUERY_PARAMS);

  if (query.type !== undefined && query.type.trim() !== '') {
    const trimmedType = query.type.trim();
    if (!ALLOWED_VEHICLE_TYPES.includes(trimmedType)) {
      throw new AppError(
        `Vehicle type must be one of: ${ALLOWED_VEHICLE_TYPES.join(', ')}.`,
        400,
        'VALIDATION_ERROR'
      );
    }
    options.type = trimmedType;
  }

  if (query.cargoWeight !== undefined && query.cargoWeight.trim() !== '') {
    const parsedWeight = Number(query.cargoWeight.trim());
    if (!Number.isFinite(parsedWeight) || parsedWeight <= 0) {
      throw new AppError(
        'cargoWeight must be a finite positive number.',
        400,
        'VALIDATION_ERROR'
      );
    }
    options.cargoWeight = parsedWeight;
  }

  return options;
};

/**
 * Validate query parameters for GET /api/trips/eligible-drivers.
 * @param {Object} query
 * @returns {Object}
 */
export const validateEligibleDriversQueryParams = (query = {}) => {
  const options = validateCommonLookupParams(query, ELIGIBLE_DRIVERS_QUERY_PARAMS);

  if (query.licenseCategory !== undefined && query.licenseCategory.trim() !== '') {
    options.licenseCategory = validateLicenseCategory(query.licenseCategory);
  }

  return options;
};

const COMPLETE_ALLOWED_FIELDS = ['finalOdometer', 'fuelConsumed', 'actualRevenue'];

/**
 * Validate payload for PATCH /api/trips/:id/complete.
 * Requires explicit finite non-negative finalOdometer and fuelConsumed values,
 * and optional finite non-negative actualRevenue.
 * @param {Object} body
 * @returns {{ finalOdometer: number, fuelConsumed: number, actualRevenue?: number | null }}
 */
export const validateCompleteTripPayload = (body) => {
  if (!isPlainObject(body)) {
    throw new AppError('Request body must be a valid JSON object.', 400, 'VALIDATION_ERROR');
  }

  const keys = Object.keys(body);
  const unexpectedFields = keys.filter((field) => !COMPLETE_ALLOWED_FIELDS.includes(field));
  if (unexpectedFields.length > 0) {
    throw new AppError(
      `Unexpected or disallowed field(s) provided: ${unexpectedFields.join(', ')}.`,
      400,
      'INVALID_FIELDS'
    );
  }

  if (!Object.prototype.hasOwnProperty.call(body, 'finalOdometer') || body.finalOdometer === undefined) {
    throw new AppError('Final odometer reading is required.', 400, 'VALIDATION_ERROR');
  }

  if (!Object.prototype.hasOwnProperty.call(body, 'fuelConsumed') || body.fuelConsumed === undefined) {
    throw new AppError('Fuel consumed is required.', 400, 'VALIDATION_ERROR');
  }

  if (!isFiniteNumber(body.finalOdometer) || body.finalOdometer < 0) {
    throw new AppError(
      'Final odometer must be a finite non-negative number.',
      400,
      'VALIDATION_ERROR'
    );
  }

  if (!isFiniteNumber(body.fuelConsumed) || body.fuelConsumed < 0) {
    throw new AppError(
      'Fuel consumed must be a finite non-negative number.',
      400,
      'VALIDATION_ERROR'
    );
  }

  const result = {
    finalOdometer: body.finalOdometer,
    fuelConsumed: body.fuelConsumed
  };

  if (
    Object.prototype.hasOwnProperty.call(body, 'actualRevenue') &&
    body.actualRevenue !== undefined &&
    body.actualRevenue !== null
  ) {
    if (!isFiniteNumber(body.actualRevenue) || body.actualRevenue < 0) {
      throw new AppError(
        'Actual revenue must be a finite non-negative number.',
        400,
        'VALIDATION_ERROR'
      );
    }
    result.actualRevenue = Math.round(body.actualRevenue * 100) / 100;
  }

  return result;
};

const CANCEL_ALLOWED_FIELDS = [
  'cancellationReason',
  'finalOdometer',
  'fuelConsumed',
  'noMovementOccurred'
];
const MIN_CANCELLATION_REASON_LENGTH = 3;
const MAX_CANCELLATION_REASON_LENGTH = 500;

/**
 * Validate payload for PATCH /api/trips/:id/cancel.
 * Requires a meaningful cancellationReason (3–500 chars) and validates optional
 * partial-journey odometer/fuel fields or explicit noMovementOccurred confirmation.
 * @param {Object} body
 */
export const validateCancelTripPayload = (body) => {
  if (!isPlainObject(body)) {
    throw new AppError('Request body must be a valid JSON object.', 400, 'VALIDATION_ERROR');
  }

  const keys = Object.keys(body);
  const unexpectedFields = keys.filter((field) => !CANCEL_ALLOWED_FIELDS.includes(field));
  if (unexpectedFields.length > 0) {
    throw new AppError(
      `Unexpected or disallowed field(s) provided: ${unexpectedFields.join(', ')}.`,
      400,
      'INVALID_FIELDS'
    );
  }

  if (
    typeof body.cancellationReason !== 'string' ||
    body.cancellationReason.trim().length < MIN_CANCELLATION_REASON_LENGTH
  ) {
    throw new AppError(
      `Cancellation reason is required and must be at least ${MIN_CANCELLATION_REASON_LENGTH} characters.`,
      400,
      'VALIDATION_ERROR'
    );
  }

  const trimmedReason = body.cancellationReason.trim();
  if (trimmedReason.length > MAX_CANCELLATION_REASON_LENGTH) {
    throw new AppError(
      `Cancellation reason cannot exceed ${MAX_CANCELLATION_REASON_LENGTH} characters.`,
      400,
      'VALIDATION_ERROR'
    );
  }

  const result = {
    cancellationReason: trimmedReason
  };

  if (body.noMovementOccurred !== undefined) {
    if (typeof body.noMovementOccurred !== 'boolean') {
      throw new AppError(
        'noMovementOccurred must be a boolean value.',
        400,
        'VALIDATION_ERROR'
      );
    }
    result.noMovementOccurred = body.noMovementOccurred;
  }

  if (body.finalOdometer !== undefined) {
    if (result.noMovementOccurred === true) {
      throw new AppError(
        'Cannot specify both noMovementOccurred: true and a finalOdometer reading.',
        400,
        'VALIDATION_ERROR'
      );
    }
    if (!isFiniteNumber(body.finalOdometer) || body.finalOdometer < 0) {
      throw new AppError(
        'Final odometer must be a finite non-negative number.',
        400,
        'VALIDATION_ERROR'
      );
    }
    if (body.fuelConsumed === undefined) {
      throw new AppError(
        'fuelConsumed is required when finalOdometer is provided.',
        400,
        'VALIDATION_ERROR'
      );
    }
    result.finalOdometer = body.finalOdometer;
  }

  if (body.fuelConsumed !== undefined) {
    if (!isFiniteNumber(body.fuelConsumed) || body.fuelConsumed < 0) {
      throw new AppError(
        'Fuel consumed must be a finite non-negative number.',
        400,
        'VALIDATION_ERROR'
      );
    }
    result.fuelConsumed = body.fuelConsumed;
  }

  return result;
};
