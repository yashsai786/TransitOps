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
 * Retrieve all registered vehicles.
 */
export const getAllVehicles = async () => {
  return Vehicle.find().sort({ createdAt: -1 }).lean();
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
 * Update editable vehicle fields while enforcing non-decreasing odometer.
 * @param {string} id
 * @param {Object} updates
 */
export const updateVehicle = async (id, updates) => {
  const vehicle = await Vehicle.findById(id);
  if (!vehicle) {
    throw new AppError('Vehicle not found.', 404, 'VEHICLE_NOT_FOUND');
  }

  if (
    Object.prototype.hasOwnProperty.call(updates, 'odometer') &&
    updates.odometer < vehicle.odometer
  ) {
    throw new AppError(
      `Odometer reading cannot decrease below current recorded value (${vehicle.odometer}).`,
      400,
      'INVALID_ODOMETER'
    );
  }

  Object.assign(vehicle, updates);

  try {
    const updatedVehicle = await vehicle.save();
    return updatedVehicle.toObject();
  } catch (error) {
    handlePersistenceError(error);
  }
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
