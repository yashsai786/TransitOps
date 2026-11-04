import Driver from '../models/Driver.js';
import Trip from '../models/Trip.js';
import { PERMISSIONS } from '../config/roles.js';
import { AppError } from '../utils/AppError.js';
import {
  attachComplianceMetadata,
  buildComplianceDateFilter,
  evaluateLicenseCompliance
} from '../utils/driverCompliance.js';

const ACTIVE_TRIP_STATUSES = ['Draft', 'Dispatched'];

const ALLOWED_STATUS_TRANSITIONS = {
  Available: ['Off Duty', 'Suspended'],
  'Off Duty': ['Available', 'Suspended'],
  Suspended: ['Available', 'Off Duty'],
  'On Trip': []
};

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

const canViewSafetyScore = (userPermissions = []) => {
  return (
    userPermissions.includes(PERMISSIONS.DRIVERS_MANAGE) ||
    userPermissions.includes(PERMISSIONS.DRIVERS_SAFETY_READ)
  );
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
 * Retrieve drivers with server-side search, filtering, compliance filtering,
 * sorting, pagination, and role-appropriate field projection.
 * @param {string[]} userPermissions
 * @param {Object} queryOptions
 */
export const getAllDrivers = async (userPermissions = [], queryOptions = {}) => {
  const {
    search,
    status,
    licenseCategory,
    compliance,
    page = 1,
    limit = 10,
    sortBy = 'createdAt',
    sortOrder = 'desc'
  } = queryOptions;

  if (sortBy === 'safetyScore' && !canViewSafetyScore(userPermissions)) {
    throw new AppError(
      'Access denied. Sorting by safetyScore requires safety read or management permission.',
      403,
      'INSUFFICIENT_PERMISSIONS'
    );
  }

  const referenceDate = new Date();
  const filter = {};

  if (status) {
    filter.status = status;
  }

  if (licenseCategory) {
    filter.licenseCategory = licenseCategory;
  }

  if (compliance) {
    Object.assign(filter, buildComplianceDateFilter(compliance, referenceDate));
  }

  if (search) {
    const searchRegex = new RegExp(search, 'i');
    filter.$or = [
      { name: searchRegex },
      { licenseNumber: searchRegex }
    ];
  }

  const direction = sortOrder === 'asc' ? 1 : -1;
  const sort = { [sortBy]: direction, _id: direction };
  const skip = (page - 1) * limit;
  const projection = buildDriverProjection(userPermissions);

  const [drivers, totalRecords] = await Promise.all([
    Driver.find(filter).select(projection).sort(sort).skip(skip).limit(limit).lean(),
    Driver.countDocuments(filter)
  ]);

  const driverIds = drivers.map((driver) => driver._id);
  const activeTripDriverIds =
    driverIds.length > 0
      ? await Trip.distinct('driver', {
          driver: { $in: driverIds },
          status: { $in: ACTIVE_TRIP_STATUSES }
        })
      : [];
  const activeDriverSet = new Set(activeTripDriverIds.map((driverId) => String(driverId)));

  const enrichedDrivers = drivers.map((driver) =>
    attachComplianceMetadata(driver, referenceDate, {
      hasActiveTrip: activeDriverSet.has(String(driver._id))
    })
  );

  const totalPages = totalRecords === 0 ? 0 : Math.ceil(totalRecords / limit);

  return {
    drivers: enrichedDrivers,
    pagination: {
      page,
      limit,
      totalRecords,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1 && totalPages > 0
    }
  };
};

/**
 * Retrieve a single driver by ObjectId scoped to caller's authorized projection.
 * @param {string} id
 * @param {string[]} userPermissions
 */
export const getDriverById = async (id, userPermissions = []) => {
  const projection = buildDriverProjection(userPermissions);
  const [driver, activeTrip] = await Promise.all([
    Driver.findById(id).select(projection).lean(),
    Trip.exists({ driver: id, status: { $in: ACTIVE_TRIP_STATUSES } })
  ]);

  if (!driver) {
    throw new AppError('Driver not found.', 404, 'DRIVER_NOT_FOUND');
  }

  return attachComplianceMetadata(driver, new Date(), {
    hasActiveTrip: Boolean(activeTrip)
  });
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
    return attachComplianceMetadata(driver.toObject());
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
    const hasActiveTrip = await Trip.exists({
      driver: id,
      status: { $in: ACTIVE_TRIP_STATUSES }
    });
    return attachComplianceMetadata(updatedDriver.toObject(), new Date(), {
      hasActiveTrip: Boolean(hasActiveTrip)
    });
  } catch (error) {
    handlePersistenceError(error);
  }
};

/**
 * Execute a controlled driver status transition using Mongoose conditional updates.
 * Enforces:
 * - No manual transitions to or out of On Trip (409 Conflict)
 * - Valid state machine transitions across Available, Off Duty, and Suspended
 * - Valid non-expired licence & absence of active trip assignments before restoring to Available
 * @param {string} id
 * @param {string} targetStatus
 */
export const updateDriverStatus = async (id, targetStatus) => {
  const driver = await Driver.findById(id);
  if (!driver) {
    throw new AppError('Driver not found.', 404, 'DRIVER_NOT_FOUND');
  }

  if (targetStatus === 'On Trip') {
    throw new AppError(
      'Manual transition to On Trip is not allowed. Trip dispatch lifecycle controls On Trip status.',
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  if (driver.status === 'On Trip') {
    throw new AppError(
      'Cannot manually change status of a driver currently On Trip. Complete or cancel the active trip first.',
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  if (driver.status === targetStatus) {
    throw new AppError(
      `Driver is already in "${targetStatus}" status.`,
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  const allowedTargets = ALLOWED_STATUS_TRANSITIONS[driver.status] || [];
  if (!allowedTargets.includes(targetStatus)) {
    throw new AppError(
      `Cannot transition driver from "${driver.status}" to "${targetStatus}".`,
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  const activeTrip = await Trip.exists({
    driver: id,
    status: { $in: ACTIVE_TRIP_STATUSES }
  });

  if (targetStatus === 'Available') {
    const compliance = evaluateLicenseCompliance(driver.licenseExpiryDate);
    if (compliance.isLicenseExpired) {
      throw new AppError(
        'Cannot set driver to Available because their licence is expired. Renew the licence expiry date first.',
        409,
        'EXPIRED_LICENSE'
      );
    }

    if (activeTrip) {
      throw new AppError(
        'Cannot restore driver to Available while assigned to an active or pending trip.',
        409,
        'ACTIVE_TRIP_EXISTS'
      );
    }
  }

  const updatedDriver = await Driver.findOneAndUpdate(
    { _id: id, status: driver.status },
    { $set: { status: targetStatus } },
    { new: true, runValidators: true }
  ).lean();

  if (!updatedDriver) {
    throw new AppError(
      'Driver status could not be updated because their operational status changed concurrently.',
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  return attachComplianceMetadata(updatedDriver, new Date(), {
    hasActiveTrip: Boolean(activeTrip)
  });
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
