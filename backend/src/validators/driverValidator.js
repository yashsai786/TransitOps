import mongoose from 'mongoose';
import { AppError } from '../utils/AppError.js';
import { COMPLIANCE_STATUSES } from '../utils/driverCompliance.js';

export const ALLOWED_LICENSE_CATEGORIES = [
  'Commercial Heavy',
  'Commercial Medium',
  'Light Vehicle',
  'Hazmat',
  'Articulated'
];

export const ALLOWED_DRIVER_STATUSES = [
  'Available',
  'On Trip',
  'Off Duty',
  'Suspended'
];

export const ALLOWED_COMPLIANCE_STATUSES = [
  COMPLIANCE_STATUSES.VALID,
  COMPLIANCE_STATUSES.EXPIRING_SOON,
  COMPLIANCE_STATUSES.EXPIRED
];

export const ALLOWED_DRIVER_SORT_FIELDS = [
  'name',
  'licenseNumber',
  'licenseExpiryDate',
  'safetyScore',
  'createdAt',
  'updatedAt'
];

export const ALLOWED_SORT_ORDERS = ['asc', 'desc'];

const ALLOWED_QUERY_PARAMS = [
  'search',
  'status',
  'licenseCategory',
  'compliance',
  'page',
  'limit',
  'sortBy',
  'sortOrder'
];

const CREATE_ALLOWED_FIELDS = [
  'name',
  'licenseNumber',
  'licenseCategory',
  'licenseExpiryDate',
  'contactNumber',
  'safetyScore',
  'status'
];

const UPDATE_ALLOWED_FIELDS = [
  'name',
  'licenseNumber',
  'licenseCategory',
  'licenseExpiryDate',
  'contactNumber',
  'safetyScore'
];

const CONTACT_NUMBER_REGEX = /^[+]?[\d\s()-]{7,20}$/;
const ISO_DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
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

/**
 * Reusable licence number normalization and validation.
 */
export const normalizeLicenseNumber = (rawLicenseNumber) => {
  if (typeof rawLicenseNumber !== 'string' || rawLicenseNumber.trim().length === 0) {
    throw new AppError('Driver license number is required.', 400, 'VALIDATION_ERROR');
  }
  return rawLicenseNumber.trim().toUpperCase();
};

/**
 * Reusable licence category validation.
 */
export const validateLicenseCategory = (rawCategory) => {
  if (
    typeof rawCategory !== 'string' ||
    !ALLOWED_LICENSE_CATEGORIES.includes(rawCategory.trim())
  ) {
    throw new AppError(
      `License category must be one of: ${ALLOWED_LICENSE_CATEGORIES.join(', ')}.`,
      400,
      'VALIDATION_ERROR'
    );
  }
  return rawCategory.trim();
};

/**
 * Reusable licence expiry date validation.
 * Prevents calendar rollover bugs (e.g., 2026-02-30 becoming March 2).
 */
export const validateLicenseExpiryDate = (rawDate) => {
  if (rawDate instanceof Date) {
    if (Number.isNaN(rawDate.getTime())) {
      throw new AppError('License expiry date must be a valid date.', 400, 'VALIDATION_ERROR');
    }
    return rawDate;
  }

  if (typeof rawDate !== 'string' || rawDate.trim().length === 0) {
    throw new AppError('License expiry date is required and must be a valid date.', 400, 'VALIDATION_ERROR');
  }

  const trimmed = rawDate.trim();
  const isoMatch = trimmed.match(ISO_DATE_ONLY_REGEX);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    if (
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() + 1 !== month ||
      parsed.getUTCDate() !== day
    ) {
      throw new AppError('License expiry date is not a valid calendar date.', 400, 'VALIDATION_ERROR');
    }
    return parsed;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError('License expiry date must be a valid date.', 400, 'VALIDATION_ERROR');
  }
  return parsed;
};

/**
 * Reusable safety score validation (0–100 finite number).
 */
export const validateSafetyScore = (rawScore) => {
  if (!isFiniteNumber(rawScore) || rawScore < 0 || rawScore > 100) {
    throw new AppError(
      'Safety score must be a finite number between 0 and 100.',
      400,
      'VALIDATION_ERROR'
    );
  }
  return rawScore;
};

/**
 * Validate MongoDB ObjectId route parameter.
 * @param {string} id
 * @returns {string}
 */
export const validateDriverId = (id) => {
  if (typeof id !== 'string' || !/^[a-fA-F0-9]{24}$/.test(id) || !mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid driver ID format.', 400, 'INVALID_OBJECT_ID');
  }
  return id;
};

/**
 * Validate and normalize payload for creating a new driver.
 * @param {Object} body
 * @returns {Object}
 */
export const validateCreateDriverPayload = (body) => {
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
        'New drivers must start with Available status and cannot be created as On Trip, Off Duty, or Suspended.',
        400,
        'INVALID_INITIAL_STATUS'
      );
    }
  }

  const {
    name,
    licenseNumber,
    licenseCategory,
    licenseExpiryDate,
    contactNumber,
    safetyScore
  } = body;

  if (typeof name !== 'string' || name.trim().length === 0) {
    throw new AppError('Driver name is required.', 400, 'VALIDATION_ERROR');
  }

  const normalizedLicense = normalizeLicenseNumber(licenseNumber);
  const validatedCategory = validateLicenseCategory(licenseCategory);
  const parsedExpiryDate = validateLicenseExpiryDate(licenseExpiryDate);

  if (
    typeof contactNumber !== 'string' ||
    !CONTACT_NUMBER_REGEX.test(contactNumber.trim())
  ) {
    throw new AppError(
      'Contact number is required and must be a valid phone number (7–20 digits/characters).',
      400,
      'VALIDATION_ERROR'
    );
  }

  const validatedScore =
    safetyScore !== undefined ? validateSafetyScore(safetyScore) : 100;

  return {
    name: name.trim(),
    licenseNumber: normalizedLicense,
    licenseCategory: validatedCategory,
    licenseExpiryDate: parsedExpiryDate,
    contactNumber: contactNumber.trim(),
    safetyScore: validatedScore,
    status: 'Available'
  };
};

/**
 * Validate and normalize payload for updating editable driver fields.
 * Rejects direct status overrides and unexpected fields.
 * @param {Object} body
 * @returns {Object}
 */
export const validateUpdateDriverPayload = (body) => {
  if (!isPlainObject(body)) {
    throw new AppError('Request body must be a valid JSON object.', 400, 'VALIDATION_ERROR');
  }

  if (Object.prototype.hasOwnProperty.call(body, 'status')) {
    throw new AppError(
      'Driver status cannot be changed directly through this endpoint.',
      400,
      'STATUS_CHANGE_NOT_ALLOWED'
    );
  }

  const keys = Object.keys(body);
  if (keys.length === 0) {
    throw new AppError(
      'At least one editable driver field must be provided for update.',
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

  if (Object.prototype.hasOwnProperty.call(body, 'name')) {
    if (typeof body.name !== 'string' || body.name.trim().length === 0) {
      throw new AppError('Driver name must be a non-empty string.', 400, 'VALIDATION_ERROR');
    }
    updates.name = body.name.trim();
  }

  if (Object.prototype.hasOwnProperty.call(body, 'licenseNumber')) {
    updates.licenseNumber = normalizeLicenseNumber(body.licenseNumber);
  }

  if (Object.prototype.hasOwnProperty.call(body, 'licenseCategory')) {
    updates.licenseCategory = validateLicenseCategory(body.licenseCategory);
  }

  if (Object.prototype.hasOwnProperty.call(body, 'licenseExpiryDate')) {
    updates.licenseExpiryDate = validateLicenseExpiryDate(body.licenseExpiryDate);
  }

  if (Object.prototype.hasOwnProperty.call(body, 'contactNumber')) {
    if (
      typeof body.contactNumber !== 'string' ||
      !CONTACT_NUMBER_REGEX.test(body.contactNumber.trim())
    ) {
      throw new AppError(
        'Contact number must be a valid phone number (7–20 digits/characters).',
        400,
        'VALIDATION_ERROR'
      );
    }
    updates.contactNumber = body.contactNumber.trim();
  }

  if (Object.prototype.hasOwnProperty.call(body, 'safetyScore')) {
    updates.safetyScore = validateSafetyScore(body.safetyScore);
  }

  return updates;
};

/**
 * Validate payload for PATCH /api/drivers/:id/status.
 * Allows only the target status field; service layer enforces transition rules and 409 conflicts.
 * @param {Object} body
 * @returns {string}
 */
export const validateUpdateDriverStatusPayload = (body) => {
  if (!isPlainObject(body)) {
    throw new AppError('Request body must be a valid JSON object.', 400, 'VALIDATION_ERROR');
  }

  const keys = Object.keys(body);
  const unexpectedFields = keys.filter((field) => field !== 'status');
  if (unexpectedFields.length > 0) {
    throw new AppError(
      `Unexpected field(s) provided: ${unexpectedFields.join(', ')}. Only "status" is permitted.`,
      400,
      'INVALID_FIELDS'
    );
  }

  if (typeof body.status !== 'string' || body.status.trim().length === 0) {
    throw new AppError('Target driver status is required.', 400, 'VALIDATION_ERROR');
  }

  const normalizedStatus = body.status.trim();
  if (!ALLOWED_DRIVER_STATUSES.includes(normalizedStatus)) {
    throw new AppError(
      `Status must be one of: ${ALLOWED_DRIVER_STATUSES.join(', ')}.`,
      400,
      'VALIDATION_ERROR'
    );
  }

  return normalizedStatus;
};

/**
 * Validate and normalize query parameters for GET /api/drivers.
 * Blocks operator injection, regex injection, and invalid filters/pagination/sort fields.
 * @param {Object} query
 * @returns {Object}
 */
export const validateDriverQueryParams = (query = {}) => {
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
    if (!ALLOWED_DRIVER_STATUSES.includes(trimmedStatus)) {
      throw new AppError(
        `Status filter must be one of: ${ALLOWED_DRIVER_STATUSES.join(', ')}.`,
        400,
        'VALIDATION_ERROR'
      );
    }
    options.status = trimmedStatus;
  }

  if (query.licenseCategory !== undefined && query.licenseCategory.trim() !== '') {
    options.licenseCategory = validateLicenseCategory(query.licenseCategory);
  }

  if (query.compliance !== undefined && query.compliance.trim() !== '') {
    const trimmedCompliance = query.compliance.trim();
    if (!ALLOWED_COMPLIANCE_STATUSES.includes(trimmedCompliance)) {
      throw new AppError(
        `Compliance filter must be one of: ${ALLOWED_COMPLIANCE_STATUSES.join(', ')}.`,
        400,
        'VALIDATION_ERROR'
      );
    }
    options.compliance = trimmedCompliance;
  }

  if (query.sortBy !== undefined && query.sortBy.trim() !== '') {
    const trimmedSortBy = query.sortBy.trim();
    if (!ALLOWED_DRIVER_SORT_FIELDS.includes(trimmedSortBy)) {
      throw new AppError(
        `sortBy must be one of: ${ALLOWED_DRIVER_SORT_FIELDS.join(', ')}.`,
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
