import Vehicle from '../models/Vehicle.js';
import Driver from '../models/Driver.js';
import Trip from '../models/Trip.js';
import MaintenanceLog from '../models/MaintenanceLog.js';
import { AppError } from '../utils/AppError.js';
import { evaluateDriverEligibility } from '../utils/driverCompliance.js';

// Only active In Progress maintenance blocks dispatch; Scheduled maintenance does not reserve vehicles
export const ACTIVE_MAINTENANCE_STATUSES = ['In Progress'];

/**
 * Validate cargo weight against a persisted vehicle's maximum load capacity (both in kg).
 * Allows cargoWeight === maxLoadCapacity; rejects zero, negative, non-finite, or exceeding values.
 *
 * @param {number} cargoWeight
 * @param {Object} vehicle
 * @returns {{ cargoWeight: number, maxLoadCapacity: number, remainingCapacity: number, utilizationPercent: number }}
 */
export const validateCargoCapacity = (cargoWeight, vehicle) => {
  if (typeof cargoWeight !== 'number' || !Number.isFinite(cargoWeight) || cargoWeight <= 0) {
    throw new AppError(
      'Cargo weight must be a finite positive number greater than 0 kg.',
      400,
      'INVALID_CARGO_WEIGHT'
    );
  }

  if (!vehicle) {
    throw new AppError('Referenced vehicle not found.', 404, 'VEHICLE_NOT_FOUND');
  }

  if (
    typeof vehicle.maxLoadCapacity !== 'number' ||
    !Number.isFinite(vehicle.maxLoadCapacity) ||
    vehicle.maxLoadCapacity <= 0
  ) {
    throw new AppError(
      'Selected vehicle does not have a valid positive maximum load capacity configured.',
      409,
      'INVALID_VEHICLE_CAPACITY'
    );
  }

  if (cargoWeight > vehicle.maxLoadCapacity) {
    throw new AppError(
      `Cargo weight (${cargoWeight} kg) exceeds vehicle ${vehicle.registrationNumber} maximum load capacity (${vehicle.maxLoadCapacity} kg).`,
      409,
      'CARGO_CAPACITY_EXCEEDED'
    );
  }

  const remainingCapacity = vehicle.maxLoadCapacity - cargoWeight;
  const utilizationPercent = Number(((cargoWeight / vehicle.maxLoadCapacity) * 100).toFixed(2));

  return {
    cargoWeight,
    maxLoadCapacity: vehicle.maxLoadCapacity,
    remainingCapacity,
    utilizationPercent
  };
};

/**
 * Validate that a vehicle exists, is Available (not Retired, In Shop, On Trip),
 * has no conflicting Dispatched trip or active maintenance, and satisfies cargo capacity.
 * Supports optional Mongoose ClientSession for atomic Phase 4B dispatch transactions.
 *
 * @param {string} vehicleId
 * @param {{ cargoWeight?: number, session?: import('mongoose').ClientSession | null }} [options]
 * @returns {Promise<Object>}
 */
export const validateVehicleAssignment = async (
  vehicleId,
  { cargoWeight, session = null } = {}
) => {
  if (!vehicleId) {
    throw new AppError('Vehicle reference is required.', 400, 'VALIDATION_ERROR');
  }

  const [vehicle, dispatchedTrip, activeMaintenance] = await Promise.all([
    Vehicle.findById(vehicleId).session(session).lean(),
    Trip.exists({ vehicle: vehicleId, status: 'Dispatched' }).session(session),
    MaintenanceLog.exists({
      vehicle: vehicleId,
      status: { $in: ACTIVE_MAINTENANCE_STATUSES }
    }).session(session)
  ]);

  if (!vehicle) {
    throw new AppError('Referenced vehicle not found.', 404, 'VEHICLE_NOT_FOUND');
  }

  if (vehicle.status === 'Retired') {
    throw new AppError(
      'Cannot assign a Retired vehicle to a trip.',
      409,
      'VEHICLE_RETIRED'
    );
  }

  if (vehicle.status === 'In Shop') {
    throw new AppError(
      'Cannot assign a vehicle while it is In Shop.',
      409,
      'VEHICLE_IN_SHOP'
    );
  }

  if (vehicle.status === 'On Trip') {
    throw new AppError(
      'Cannot assign a vehicle that is currently On Trip.',
      409,
      'VEHICLE_ON_TRIP'
    );
  }

  if (vehicle.status !== 'Available') {
    throw new AppError(
      `Cannot assign vehicle with status "${vehicle.status}".`,
      409,
      'VEHICLE_NOT_ELIGIBLE'
    );
  }

  if (dispatchedTrip) {
    throw new AppError(
      'Cannot assign vehicle because it is already assigned to a dispatched trip.',
      409,
      'VEHICLE_ALREADY_DISPATCHED'
    );
  }

  if (activeMaintenance) {
    throw new AppError(
      'Cannot assign vehicle because it has active in-progress maintenance.',
      409,
      'ACTIVE_MAINTENANCE_EXISTS'
    );
  }

  if (cargoWeight !== undefined) {
    validateCargoCapacity(cargoWeight, vehicle);
  }

  return vehicle;
};

/**
 * Validate that a driver exists, is Available (not Suspended, Off Duty, On Trip),
 * holds a non-expired licence, and has no conflicting Dispatched trip.
 * Reuses centralized driver compliance and eligibility utilities.
 *
 * @param {string} driverId
 * @param {{ referenceDate?: Date, session?: import('mongoose').ClientSession | null }} [options]
 * @returns {Promise<{ driver: Object, compliance: Object }>}
 */
export const validateDriverAssignment = async (
  driverId,
  { referenceDate = new Date(), session = null } = {}
) => {
  if (!driverId) {
    throw new AppError('Driver reference is required.', 400, 'VALIDATION_ERROR');
  }

  const [driver, dispatchedTrip] = await Promise.all([
    Driver.findById(driverId).session(session).lean(),
    Trip.exists({ driver: driverId, status: 'Dispatched' }).session(session)
  ]);

  if (!driver) {
    throw new AppError('Referenced driver not found.', 404, 'DRIVER_NOT_FOUND');
  }

  const evaluation = evaluateDriverEligibility(driver, referenceDate, {
    hasActiveTrip: Boolean(dispatchedTrip)
  });

  if (!evaluation.eligible) {
    if (driver.status === 'Suspended') {
      throw new AppError(
        'Cannot assign a Suspended driver to a trip.',
        409,
        'DRIVER_SUSPENDED'
      );
    }
    if (driver.status === 'Off Duty') {
      throw new AppError(
        'Cannot assign an Off Duty driver to a trip.',
        409,
        'DRIVER_OFF_DUTY'
      );
    }
    if (driver.status === 'On Trip') {
      throw new AppError(
        'Cannot assign a driver who is currently On Trip.',
        409,
        'DRIVER_ON_TRIP'
      );
    }
    if (dispatchedTrip) {
      throw new AppError(
        'Cannot assign driver because they are already assigned to a dispatched trip.',
        409,
        'DRIVER_ALREADY_DISPATCHED'
      );
    }
    if (evaluation.compliance?.isLicenseExpired) {
      throw new AppError(
        'Cannot assign a driver with an expired licence to a trip.',
        409,
        'EXPIRED_LICENSE'
      );
    }

    throw new AppError(
      evaluation.reasons.join(' ') || 'Driver is not eligible for trip assignment.',
      409,
      'DRIVER_NOT_ELIGIBLE'
    );
  }

  return {
    driver,
    compliance: evaluation.compliance
  };
};

/**
 * Validate complete trip resource assignment (vehicle, driver, and cargo capacity).
 * Drafts do not reserve resources; Phase 4B dispatch must revalidate atomically inside a transaction.
 *
 * @param {{ vehicleId: string, driverId: string, cargoWeight?: number, referenceDate?: Date, session?: import('mongoose').ClientSession | null }} params
 * @returns {Promise<{ vehicle: Object, driver: Object, compliance: Object }>}
 */
export const validateTripResources = async ({
  vehicleId,
  driverId,
  cargoWeight,
  referenceDate = new Date(),
  session = null
}) => {
  const [vehicle, driverResult] = await Promise.all([
    validateVehicleAssignment(vehicleId, { cargoWeight, session }),
    validateDriverAssignment(driverId, { referenceDate, session })
  ]);

  return {
    vehicle,
    driver: driverResult.driver,
    compliance: driverResult.compliance
  };
};
