import Driver from '../models/Driver.js';
import Trip from '../models/Trip.js';
import { PERMISSIONS } from '../config/roles.js';
import { AppError } from '../utils/AppError.js';

/**
 * Translate Mongoose persistence errors into safe client-friendly errors.
 */
const handlePersistenceError = (error) => {
  if (error?.code === 11000) {
    throw new AppError(
      'A driver with this license number already exists.',
      409,
      'DUPLICATE_LICENSE_NUMBER'
    );
  }

  if (error?.name === 'ValidationError') {
    const firstMessage = Object.values(error.errors || {})[0]?.message || 'Invalid driver data.';
    throw new AppError(firstMessage, 400, 'VALIDATION_ERROR');
  }

  if (error?.name === 'CastError') {
    throw new AppError('Invalid driver identifier or field format.', 400, 'VALIDATION_ERROR');
  }

  throw error;
};

/**
 * Build least-privilege Mongoose field projection based on caller's verified permissions.
 * Personal contactNumber is returned only to users with drivers:manage.
 * Safety score is returned to users with drivers:manage or drivers:safety:read.
 */
const buildDriverProjection = (userPermissions = []) => {
  const projection = {
    name: 1,
    licenseNumber: 1,
    licenseCategory: 1,
    licenseExpiryDate: 1,
    status: 1,
    createdAt: 1,
    updatedAt: 1
  };

  if (userPermissions.includes(PERMISSIONS.DRIVERS_MANAGE)) {
    projection.contactNumber = 1;
    projection.safetyScore = 1;
  } else if (userPermissions.includes(PERMISSIONS.DRIVERS_SAFETY_READ)) {
    projection.safetyScore = 1;
  }

  return projection;
};

/**
 * Retrieve all registered drivers scoped to caller's authorized projection.
 * @param {string[]} userPermissions
 */
export const getAllDrivers = async (userPermissions = []) => {
  const projection = buildDriverProjection(userPermissions);
  return Driver.find().select(projection).sort({ createdAt: -1 }).lean();
};

/**
 * Retrieve a single driver by ObjectId scoped to caller's authorized projection.
 * @param {string} id
 * @param {string[]} userPermissions
 */
export const getDriverById = async (id, userPermissions = []) => {
  const projection = buildDriverProjection(userPermissions);
  const driver = await Driver.findById(id).select(projection).lean();

  if (!driver) {
    throw new AppError('Driver not found.', 404, 'DRIVER_NOT_FOUND');
  }

  return driver;
};

/**
 * Register a new driver with default Available status.
 * @param {Object} driverData
 */
export const createDriver = async (driverData) => {
  try {
    const driver = await Driver.create({
      ...driverData,
      status: 'Available'
    });
    return driver.toObject();
  } catch (error) {
    handlePersistenceError(error);
  }
};

/**
 * Update editable driver fields. Rejects edits while driver is On Trip.
 * @param {string} id
 * @param {Object} updates
 */
export const updateDriver = async (id, updates) => {
  const driver = await Driver.findById(id);
  if (!driver) {
    throw new AppError('Driver not found.', 404, 'DRIVER_NOT_FOUND');
  }

  if (driver.status === 'On Trip') {
    throw new AppError(
      'Cannot update driver details while currently On Trip.',
      409,
      'DRIVER_ON_TRIP'
    );
  }

  Object.assign(driver, updates);

  try {
    const updatedDriver = await driver.save();
    return updatedDriver.toObject();
  } catch (error) {
    handlePersistenceError(error);
  }
};

/**
 * Safely delete an unused driver record after checking active status
 * and absence of Trip references.
 * @param {string} id
 */
export const deleteDriver = async (id) => {
  const driver = await Driver.findById(id);
  if (!driver) {
    throw new AppError('Driver not found.', 404, 'DRIVER_NOT_FOUND');
  }

  if (driver.status === 'On Trip') {
    throw new AppError(
      'Cannot delete a driver while status is "On Trip".',
      409,
      'DRIVER_IN_USE'
    );
  }

  const hasTrips = await Trip.exists({ driver: id });
  if (hasTrips) {
    throw new AppError(
      'Cannot delete driver because they are referenced by existing trip records.',
      409,
      'DRIVER_HAS_REFERENCES'
    );
  }

  const deleted = await Driver.findOneAndDelete({
    _id: id,
    status: { $ne: 'On Trip' }
  });

  if (!deleted) {
    throw new AppError(
      'Driver could not be deleted because their status changed concurrently.',
      409,
      'DRIVER_IN_USE'
    );
  }

  return deleted.toObject();
};
