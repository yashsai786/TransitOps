import mongoose from 'mongoose';
import { AppError } from '../utils/AppError.js';

export const ALLOWED_LICENSE_CATEGORIES = [
  'Commercial Heavy',
  'Commercial Medium',
  'Light Vehicle',
  'Hazmat',
  'Articulated'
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

const isPlainObject = (value) => {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
};

const isFiniteNumber = (value) => {
  return typeof value === 'number' && Number.isFinite(value);
};

const parseValidDate = (rawDate, fieldName) => {
  if (rawDate instanceof Date) {
    if (Number.isNaN(rawDate.getTime())) {
      throw new AppError(`${fieldName} must be a valid date.`, 400, 'VALIDATION_ERROR');
    }
    return rawDate;
  }

  if (typeof rawDate !== 'string' || rawDate.trim().length === 0) {
    throw new AppError(`${fieldName} is required and must be a valid date.`, 400, 'VALIDATION_ERROR');
  }

  const parsed = new Date(rawDate.trim());
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError(`${fieldName} must be a valid date.`, 400, 'VALIDATION_ERROR');
  }

  return parsed;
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

  if (typeof licenseNumber !== 'string' || licenseNumber.trim().length === 0) {
    throw new AppError('Driver license number is required.', 400, 'VALIDATION_ERROR');
  }

  if (
    typeof licenseCategory !== 'string' ||
    !ALLOWED_LICENSE_CATEGORIES.includes(licenseCategory.trim())
  ) {
    throw new AppError(
      `License category must be one of: ${ALLOWED_LICENSE_CATEGORIES.join(', ')}.`,
      400,
      'VALIDATION_ERROR'
    );
  }

  const parsedExpiryDate = parseValidDate(licenseExpiryDate, 'License expiry date');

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

  if (
    safetyScore !== undefined &&
    (!isFiniteNumber(safetyScore) || safetyScore < 0 || safetyScore > 100)
  ) {
    throw new AppError(
      'Safety score must be a number between 0 and 100.',
      400,
      'VALIDATION_ERROR'
    );
  }

  return {
    name: name.trim(),
    licenseNumber: licenseNumber.trim().toUpperCase(),
    licenseCategory: licenseCategory.trim(),
    licenseExpiryDate: parsedExpiryDate,
    contactNumber: contactNumber.trim(),
    safetyScore: safetyScore !== undefined ? safetyScore : 100,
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
    if (typeof body.licenseNumber !== 'string' || body.licenseNumber.trim().length === 0) {
      throw new AppError('Driver license number must be a non-empty string.', 400, 'VALIDATION_ERROR');
    }
    updates.licenseNumber = body.licenseNumber.trim().toUpperCase();
  }

  if (Object.prototype.hasOwnProperty.call(body, 'licenseCategory')) {
    if (
      typeof body.licenseCategory !== 'string' ||
      !ALLOWED_LICENSE_CATEGORIES.includes(body.licenseCategory.trim())
    ) {
      throw new AppError(
        `License category must be one of: ${ALLOWED_LICENSE_CATEGORIES.join(', ')}.`,
        400,
        'VALIDATION_ERROR'
      );
    }
    updates.licenseCategory = body.licenseCategory.trim();
  }

  if (Object.prototype.hasOwnProperty.call(body, 'licenseExpiryDate')) {
    updates.licenseExpiryDate = parseValidDate(body.licenseExpiryDate, 'License expiry date');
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
    if (!isFiniteNumber(body.safetyScore) || body.safetyScore < 0 || body.safetyScore > 100) {
      throw new AppError(
        'Safety score must be a number between 0 and 100.',
        400,
        'VALIDATION_ERROR'
      );
    }
    updates.safetyScore = body.safetyScore;
  }

  return updates;
};
