import Trip from '../models/Trip.js';
import Vehicle from '../models/Vehicle.js';
import Driver from '../models/Driver.js';
import FuelLog from '../models/FuelLog.js';
import Expense from '../models/Expense.js';
import { AppError } from '../utils/AppError.js';
import { evaluateLicenseCompliance } from '../utils/driverCompliance.js';

const VEHICLE_POPULATE_SELECT = 'registrationNumber model type maxLoadCapacity status';
const DRIVER_POPULATE_SELECT = 'name licenseCategory licenseExpiryDate status';

/**
 * Translate Mongoose persistence errors into safe client-friendly AppErrors.
 */
const handlePersistenceError = (error) => {
  if (error?.name === 'ValidationError') {
    const firstMessage = Object.values(error.errors || {})[0]?.message || 'Invalid trip data.';
    throw new AppError(firstMessage, 400, 'VALIDATION_ERROR');
  }

  if (error?.name === 'CastError') {
    throw new AppError('Invalid trip identifier or reference format.', 400, 'VALIDATION_ERROR');
  }

  throw error;
};

/**
 * Verify referenced Vehicle and Driver records exist and are not clearly ineligible
 * (Retired vehicle, Suspended driver, or expired-licence driver).
 * Does not modify vehicle or driver status.
 */
const validateTripResources = async (vehicleId, driverId) => {
  const [vehicle, driver] = await Promise.all([
    Vehicle.findById(vehicleId).lean(),
    Driver.findById(driverId).lean()
  ]);

  if (!vehicle) {
    throw new AppError('Referenced vehicle not found.', 404, 'VEHICLE_NOT_FOUND');
  }

  if (!driver) {
    throw new AppError('Referenced driver not found.', 404, 'DRIVER_NOT_FOUND');
  }

  if (vehicle.status === 'Retired') {
    throw new AppError(
      'Cannot assign a Retired vehicle to a trip.',
      409,
      'VEHICLE_RETIRED'
    );
  }

  if (driver.status === 'Suspended') {
    throw new AppError(
      'Cannot assign a Suspended driver to a trip.',
      409,
      'DRIVER_SUSPENDED'
    );
  }

  const compliance = evaluateLicenseCompliance(driver.licenseExpiryDate);
  if (compliance.isLicenseExpired) {
    throw new AppError(
      'Cannot assign a driver with an expired licence to a trip.',
      409,
      'EXPIRED_LICENSE'
    );
  }

  return { vehicle, driver };
};

/**
 * Retrieve trips with server-side search, filtering, sorting, pagination,
 * and populated Vehicle/Driver references.
 * @param {Object} queryOptions
 */
export const getAllTrips = async (queryOptions = {}) => {
  const {
    search,
    status,
    vehicleId,
    driverId,
    page = 1,
    limit = 10,
    sortBy = 'createdAt',
    sortOrder = 'desc'
  } = queryOptions;

  const filter = {};

  if (status) {
    filter.status = status;
  }

  if (vehicleId) {
    filter.vehicle = vehicleId;
  }

  if (driverId) {
    filter.driver = driverId;
  }

  if (search) {
    const searchRegex = new RegExp(search, 'i');
    filter.$or = [
      { source: searchRegex },
      { destination: searchRegex }
    ];
  }

  const direction = sortOrder === 'asc' ? 1 : -1;
  const sort = { [sortBy]: direction, _id: direction };
  const skip = (page - 1) * limit;

  const [trips, totalRecords] = await Promise.all([
    Trip.find(filter)
      .populate('vehicle', VEHICLE_POPULATE_SELECT)
      .populate('driver', DRIVER_POPULATE_SELECT)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Trip.countDocuments(filter)
  ]);

  const totalPages = totalRecords === 0 ? 0 : Math.ceil(totalRecords / limit);

  return {
    trips,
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
 * Retrieve a single trip by ObjectId with populated vehicle and driver details.
 * @param {string} id
 */
export const getTripById = async (id) => {
  const trip = await Trip.findById(id)
    .populate('vehicle', VEHICLE_POPULATE_SELECT)
    .populate('driver', DRIVER_POPULATE_SELECT)
    .lean();

  if (!trip) {
    throw new AppError('Trip not found.', 404, 'TRIP_NOT_FOUND');
  }

  return trip;
};

/**
 * Create a new Draft trip without altering vehicle or driver operational statuses.
 * @param {Object} tripData
 */
export const createTrip = async (tripData) => {
  await validateTripResources(tripData.vehicle, tripData.driver);

  try {
    const created = await Trip.create({
      ...tripData,
      status: 'Draft'
    });

    return await getTripById(String(created._id));
  } catch (error) {
    handlePersistenceError(error);
  }
};

/**
 * Update editable fields on a Draft trip.
 * Prohibits edits on Dispatched, Completed, or Cancelled trips with 409 Conflict.
 * @param {string} id
 * @param {Object} updates
 */
export const updateTrip = async (id, updates) => {
  const existingTrip = await Trip.findById(id).lean();
  if (!existingTrip) {
    throw new AppError('Trip not found.', 404, 'TRIP_NOT_FOUND');
  }

  if (existingTrip.status !== 'Draft') {
    throw new AppError(
      `Cannot edit trip while status is "${existingTrip.status}". Only Draft trips can be updated.`,
      409,
      'TRIP_NOT_EDITABLE'
    );
  }

  if (updates.vehicle || updates.driver) {
    const targetVehicleId = updates.vehicle || String(existingTrip.vehicle);
    const targetDriverId = updates.driver || String(existingTrip.driver);
    await validateTripResources(targetVehicleId, targetDriverId);
  }

  try {
    const updatedTrip = await Trip.findOneAndUpdate(
      { _id: id, status: 'Draft' },
      { $set: updates },
      { new: true, runValidators: true }
    )
      .populate('vehicle', VEHICLE_POPULATE_SELECT)
      .populate('driver', DRIVER_POPULATE_SELECT)
      .lean();

    if (!updatedTrip) {
      throw new AppError(
        'Trip could not be updated because its status changed concurrently.',
        409,
        'TRIP_NOT_EDITABLE'
      );
    }

    return updatedTrip;
  } catch (error) {
    handlePersistenceError(error);
  }
};

/**
 * Permanently delete an unused Draft trip after verifying absence of FuelLog and Expense references.
 * Preserves Dispatched, Completed, and Cancelled trip history and never cascade-deletes records.
 * @param {string} id
 */
export const deleteTrip = async (id) => {
  const trip = await Trip.findById(id).lean();
  if (!trip) {
    throw new AppError('Trip not found.', 404, 'TRIP_NOT_FOUND');
  }

  if (trip.status !== 'Draft') {
    throw new AppError(
      `Cannot delete trip while status is "${trip.status}". Only unused Draft trips can be deleted.`,
      409,
      'TRIP_NOT_DELETABLE'
    );
  }

  const [hasFuelLogs, hasExpenses] = await Promise.all([
    FuelLog.exists({ trip: id }),
    Expense.exists({ trip: id })
  ]);

  const blockingReferences = [];
  if (hasFuelLogs) blockingReferences.push('fuel logs');
  if (hasExpenses) blockingReferences.push('expenses');

  if (blockingReferences.length > 0) {
    throw new AppError(
      `Cannot delete trip because it has existing ${blockingReferences.join(' and ')}.`,
      409,
      'TRIP_HAS_REFERENCES'
    );
  }

  const deleted = await Trip.findOneAndDelete({
    _id: id,
    status: 'Draft'
  }).lean();

  if (!deleted) {
    throw new AppError(
      'Trip could not be deleted because its status changed concurrently.',
      409,
      'TRIP_NOT_DELETABLE'
    );
  }

  return deleted;
};
