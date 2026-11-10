import Vehicle from '../models/Vehicle.js';
import Trip from '../models/Trip.js';
import MaintenanceLog from '../models/MaintenanceLog.js';
import FuelLog from '../models/FuelLog.js';
import Expense from '../models/Expense.js';
import { AppError } from '../utils/AppError.js';

/**
 * Translate Mongoose persistence errors into safe, client-friendly AppErrors
 * without leaking raw database internals.
 */
const handlePersistenceError = (error) => {
  if (error?.code === 11000) {
    throw new AppError(
      'A vehicle with this registration number already exists.',
      409,
      'DUPLICATE_REGISTRATION_NUMBER'
    );
  }

  if (error?.name === 'ValidationError') {
    const firstMessage = Object.values(error.errors || {})[0]?.message || 'Invalid vehicle data.';
    throw new AppError(firstMessage, 400, 'VALIDATION_ERROR');
  }

  if (error?.name === 'CastError') {
    throw new AppError('Invalid vehicle identifier or field format.', 400, 'VALIDATION_ERROR');
  }

  throw error;
};

/**
 * Retrieve vehicles using server-side search, filtering, sorting, and pagination.
 * @param {Object} queryOptions
 */
export const getAllVehicles = async (queryOptions = {}) => {
  const {
    search,
    status,
    type,
    page = 1,
    limit = 10,
    sortBy = 'createdAt',
    sortOrder = 'desc'
  } = queryOptions;

  const filter = {};

  if (status) {
    filter.status = status;
  }

  if (type) {
    filter.type = type;
  }

  if (search) {
    const searchRegex = new RegExp(search, 'i');
    filter.$or = [
      { registrationNumber: searchRegex },
      { model: searchRegex }
    ];
  }

  const direction = sortOrder === 'asc' ? 1 : -1;
  const sort = { [sortBy]: direction, _id: direction };
  const skip = (page - 1) * limit;

  const [vehicles, totalRecords] = await Promise.all([
    Vehicle.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    Vehicle.countDocuments(filter)
  ]);

  const totalPages = totalRecords === 0 ? 0 : Math.ceil(totalRecords / limit);

  return {
    vehicles,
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
 * Retrieve a single vehicle by ObjectId.
 * @param {string} id
 */
export const getVehicleById = async (id) => {
  const vehicle = await Vehicle.findById(id).lean();
  if (!vehicle) {
    throw new AppError('Vehicle not found.', 404, 'VEHICLE_NOT_FOUND');
  }
  return vehicle;
};

/**
 * Register a new vehicle. Relies on MongoDB unique index + duplicate-key handling.
 * @param {Object} vehicleData
 */
export const createVehicle = async (vehicleData) => {
  try {
    const vehicle = await Vehicle.create({
      ...vehicleData,
      status: 'Available'
    });
    return vehicle.toObject();
  } catch (error) {
    handlePersistenceError(error);
  }
};

/**
 * Update editable vehicle fields while enforcing non-decreasing odometer
 * and preventing edits while On Trip or assigned to a dispatched trip.
 * Uses a conditional update to prevent concurrent dispatch/odometer conflicts.
 * @param {string} id
 * @param {Object} updates
 */
export const updateVehicle = async (id, updates) => {
  const [vehicle, hasDispatchedTrip] = await Promise.all([
    Vehicle.findById(id).lean(),
    Trip.exists({ vehicle: id, status: 'Dispatched' })
  ]);

  if (!vehicle) {
    throw new AppError('Vehicle not found.', 404, 'VEHICLE_NOT_FOUND');
  }

  if (vehicle.status === 'On Trip' || hasDispatchedTrip) {
    throw new AppError(
      'Cannot update vehicle details while it is currently On Trip.',
      409,
      'VEHICLE_ON_TRIP'
    );
  }

  const hasOdometerUpdate = Object.prototype.hasOwnProperty.call(updates, 'odometer');
  if (hasOdometerUpdate && updates.odometer < vehicle.odometer) {
    throw new AppError(
      `Odometer reading cannot decrease below current recorded value (${vehicle.odometer}).`,
      400,
      'INVALID_ODOMETER'
    );
  }

  const filter = {
    _id: id,
    status: { $ne: 'On Trip' }
  };
  if (hasOdometerUpdate) {
    filter.odometer = { $lte: updates.odometer };
  }

  try {
    const updatedVehicle = await Vehicle.findOneAndUpdate(
      filter,
      { $set: updates },
      { new: true, runValidators: true }
    ).lean();

    if (!updatedVehicle) {
      throw new AppError(
        'Vehicle could not be updated because its status or odometer changed concurrently.',
        409,
        'VEHICLE_CONFLICT'
      );
    }

    return updatedVehicle;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    handlePersistenceError(error);
  }
};

/**
 * Safely retire an Available vehicle while preserving all historical records.
 * Prohibits retiring vehicles that are already Retired, On Trip, In Shop,
 * or linked to active/pending trips or maintenance logs.
 * @param {string} id
 */
export const retireVehicle = async (id) => {
  const vehicle = await Vehicle.findById(id);
  if (!vehicle) {
    throw new AppError('Vehicle not found.', 404, 'VEHICLE_NOT_FOUND');
  }

  if (vehicle.status === 'Retired') {
    throw new AppError('Vehicle is already retired.', 409, 'VEHICLE_ALREADY_RETIRED');
  }

  if (vehicle.status === 'On Trip') {
    throw new AppError(
      'Cannot retire a vehicle that is currently On Trip.',
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  if (vehicle.status === 'In Shop') {
    throw new AppError(
      'Cannot retire a vehicle while it is In Shop. Complete active maintenance first.',
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  if (vehicle.status !== 'Available') {
    throw new AppError(
      `Cannot retire vehicle from "${vehicle.status}" status.`,
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  const [hasActiveTrip, hasActiveMaintenance] = await Promise.all([
    Trip.exists({ vehicle: id, status: { $in: ['Draft', 'Dispatched'] } }),
    MaintenanceLog.exists({ vehicle: id, status: { $in: ['Scheduled', 'In Progress'] } })
  ]);

  if (hasActiveTrip) {
    throw new AppError(
      'Cannot retire vehicle because it is assigned to an active or pending trip.',
      409,
      'ACTIVE_TRIP_EXISTS'
    );
  }

  if (hasActiveMaintenance) {
    throw new AppError(
      'Cannot retire vehicle because it has scheduled or in-progress maintenance.',
      409,
      'ACTIVE_MAINTENANCE_EXISTS'
    );
  }

  const retiredVehicle = await Vehicle.findOneAndUpdate(
    { _id: id, status: 'Available' },
    { $set: { status: 'Retired' } },
    { new: true, runValidators: true }
  ).lean();

  if (!retiredVehicle) {
    throw new AppError(
      'Vehicle could not be retired because its operational status changed concurrently.',
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  return retiredVehicle;
};

/**
 * Safely delete an unused vehicle record after verifying active status
 * and absence of operational or financial references.
 * @param {string} id
 */
export const deleteVehicle = async (id) => {
  const vehicle = await Vehicle.findById(id);
  if (!vehicle) {
    throw new AppError('Vehicle not found.', 404, 'VEHICLE_NOT_FOUND');
  }

  if (vehicle.status === 'On Trip' || vehicle.status === 'In Shop') {
    throw new AppError(
      `Cannot delete vehicle while status is "${vehicle.status}".`,
      409,
      'VEHICLE_IN_USE'
    );
  }

  const [hasTrips, hasMaintenance, hasFuelLogs, hasExpenses] = await Promise.all([
    Trip.exists({ vehicle: id }),
    MaintenanceLog.exists({ vehicle: id }),
    FuelLog.exists({ vehicle: id }),
    Expense.exists({ vehicle: id })
  ]);

  const blockingReferences = [];
  if (hasTrips) blockingReferences.push('trips');
  if (hasMaintenance) blockingReferences.push('maintenance logs');
  if (hasFuelLogs) blockingReferences.push('fuel logs');
  if (hasExpenses) blockingReferences.push('expenses');

  if (blockingReferences.length > 0) {
    throw new AppError(
      `Cannot delete vehicle because it has existing ${blockingReferences.join(', ')}.`,
      409,
      'VEHICLE_HAS_REFERENCES'
    );
  }

  const deleted = await Vehicle.findOneAndDelete({
    _id: id,
    status: { $nin: ['On Trip', 'In Shop'] }
  });

  if (!deleted) {
    throw new AppError(
      'Vehicle could not be deleted because its status changed or it no longer exists.',
      409,
      'VEHICLE_IN_USE'
    );
  }

  return deleted.toObject();
};
