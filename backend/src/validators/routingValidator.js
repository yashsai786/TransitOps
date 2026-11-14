import { AppError } from '../utils/AppError.js';

const ALLOWED_GEOCODE_PARAMS = ['q', 'limit'];
const ALLOWED_CALCULATE_ROUTE_FIELDS = [
  'sourceLatitude',
  'sourceLongitude',
  'destinationLatitude',
  'destinationLongitude'
];
const MIN_QUERY_LENGTH = 2;
const MAX_QUERY_LENGTH = 200;
const DEFAULT_LIMIT = 5;
const MAX_LIMIT = 10;

const isPlainObject = (value) => {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
};

/**
 * Validate query parameters for GET /api/routing/geocode.
 * Prevents operator injection, empty/oversized queries, and unsafe limits.
 * @param {Object} query
 * @returns {{ query: string, limit: number }}
 */
export const validateGeocodeQueryParams = (query = {}) => {
  if (!isPlainObject(query)) {
    throw new AppError('Invalid query parameters.', 400, 'VALIDATION_ERROR');
  }

  const keys = Object.keys(query);
  const unexpectedParams = keys.filter((key) => !ALLOWED_GEOCODE_PARAMS.includes(key));
  if (unexpectedParams.length > 0) {
    throw new AppError(
      `Unsupported query parameter(s): ${unexpectedParams.join(', ')}.`,
      400,
      'INVALID_QUERY_PARAMETERS'
    );
  }

  for (const key of keys) {
    if (query[key] !== undefined && typeof query[key] !== 'string') {
      throw new AppError(
        `Query parameter "${key}" must be a plain string value.`,
        400,
        'INVALID_QUERY_PARAMETERS'
      );
    }
  }

  if (typeof query.q !== 'string' || query.q.trim().length === 0) {
    throw new AppError('Location search query "q" is required.', 400, 'VALIDATION_ERROR');
  }

  const trimmedQuery = query.q.trim();
  if (trimmedQuery.length < MIN_QUERY_LENGTH) {
    throw new AppError(
      `Location search query must be at least ${MIN_QUERY_LENGTH} characters.`,
      400,
      'VALIDATION_ERROR'
    );
  }

  if (trimmedQuery.length > MAX_QUERY_LENGTH) {
    throw new AppError(
      `Location search query cannot exceed ${MAX_QUERY_LENGTH} characters.`,
      400,
      'VALIDATION_ERROR'
    );
  }

  let limit = DEFAULT_LIMIT;
  if (query.limit !== undefined && query.limit.trim() !== '') {
    const rawLimit = query.limit.trim();
    if (!/^\d+$/.test(rawLimit)) {
      throw new AppError('limit must be a positive integer.', 400, 'VALIDATION_ERROR');
    }
    const parsedLimit = Number.parseInt(rawLimit, 10);
    if (!Number.isSafeInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > MAX_LIMIT) {
      throw new AppError(
        `limit must be an integer between 1 and ${MAX_LIMIT}.`,
        400,
        'VALIDATION_ERROR'
      );
    }
    limit = parsedLimit;
  }

  return {
    query: trimmedQuery,
    limit
  };
};

const parseCoordinateNumber = (value, fieldName, min, max) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new AppError(
      `${fieldName} must be a finite number.`,
      400,
      'INVALID_COORDINATES'
    );
  }
  if (value < min || value > max) {
    throw new AppError(
      `${fieldName} must be between ${min} and ${max}.`,
      400,
      'INVALID_COORDINATES'
    );
  }
  return value;
};

/**
 * Validate request body for POST /api/routing/calculate.
 * Rejects malformed, out-of-bounds, unexpected, or identical coordinate pairs.
 * @param {Object} body
 * @returns {{ sourceLatitude: number, sourceLongitude: number, destinationLatitude: number, destinationLongitude: number }}
 */
export const validateCalculateRoutePayload = (body) => {
  if (!isPlainObject(body)) {
    throw new AppError('Request body must be a valid JSON object.', 400, 'VALIDATION_ERROR');
  }

  const unexpectedFields = Object.keys(body).filter(
    (field) => !ALLOWED_CALCULATE_ROUTE_FIELDS.includes(field)
  );
  if (unexpectedFields.length > 0) {
    throw new AppError(
      `Unexpected or disallowed field(s) provided: ${unexpectedFields.join(', ')}.`,
      400,
      'INVALID_FIELDS'
    );
  }

  const sourceLatitude = parseCoordinateNumber(body.sourceLatitude, 'sourceLatitude', -90, 90);
  const sourceLongitude = parseCoordinateNumber(body.sourceLongitude, 'sourceLongitude', -180, 180);
  const destinationLatitude = parseCoordinateNumber(
    body.destinationLatitude,
    'destinationLatitude',
    -90,
    90
  );
  const destinationLongitude = parseCoordinateNumber(
    body.destinationLongitude,
    'destinationLongitude',
    -180,
    180
  );

  if (
    Math.abs(sourceLatitude - destinationLatitude) < 1e-6 &&
    Math.abs(sourceLongitude - destinationLongitude) < 1e-6
  ) {
    throw new AppError(
      'Source and destination coordinates cannot be identical.',
      400,
      'IDENTICAL_COORDINATES'
    );
  }

  return {
    sourceLatitude,
    sourceLongitude,
    destinationLatitude,
    destinationLongitude
  };
};
