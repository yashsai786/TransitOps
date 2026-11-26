import mongoose from 'mongoose';
import Trip from '../models/Trip.js';
import Vehicle from '../models/Vehicle.js';
import Driver from '../models/Driver.js';
import MaintenanceLog from '../models/MaintenanceLog.js';
import FuelLog from '../models/FuelLog.js';
import Expense from '../models/Expense.js';
import { AppError } from '../utils/AppError.js';
import {
  evaluateLicenseCompliance,
  evaluateDriverEligibility,
  buildNonExpiredLicenseFilter
} from '../utils/driverCompliance.js';
import {
  ACTIVE_MAINTENANCE_STATUSES,
  validateTripResources
} from './tripValidationService.js';
import { calculateRoute } from './routingService.js';

const VEHICLE_POPULATE_SELECT = 'registrationNumber model type maxLoadCapacity status';
const DRIVER_POPULATE_SELECT = 'name licenseCategory licenseExpiryDate status';
const ELIGIBLE_VEHICLE_SELECT = 'registrationNumber model type maxLoadCapacity odometer status';
const ELIGIBLE_DRIVER_SELECT = 'name licenseCategory licenseExpiryDate safetyScore status';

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
 * Derive fuel efficiency (km/L) when actualDistance is recorded and fuelConsumed > 0.
 * Returns null when fuelConsumed is 0 or historical odometer/distance data is unavailable.
 */
const calculateFuelEfficiency = (trip) => {
  if (
    !trip ||
    trip.status !== 'Completed' ||
    typeof trip.actualDistance !== 'number' ||
    !Number.isFinite(trip.actualDistance) ||
    typeof trip.fuelConsumed !== 'number' ||
    !Number.isFinite(trip.fuelConsumed) ||
    trip.fuelConsumed <= 0
  ) {
    return null;
  }

  return Number((trip.actualDistance / trip.fuelConsumed).toFixed(2));
};

/**
 * Normalize optional historical fields and attach derived fuelEfficiency without
 * fabricating missing odometer/distance values on legacy records.
 */
const attachDerivedTripTelemetry = (trip) => {
  if (!trip) {
    return trip;
  }

  const initialOdometer =
    typeof trip.initialOdometer === 'number' && Number.isFinite(trip.initialOdometer)
      ? trip.initialOdometer
      : null;

  const actualDistance =
    typeof trip.actualDistance === 'number' && Number.isFinite(trip.actualDistance)
      ? trip.actualDistance
      : null;

  return {
    ...trip,
    initialOdometer,
    actualDistance,
    fuelEfficiency: calculateFuelEfficiency({ ...trip, actualDistance })
  };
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
    trips: trips.map(attachDerivedTripTelemetry),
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

  return attachDerivedTripTelemetry(trip);
};

const EMPTY_ROUTE_METADATA = {
  sourceCoordinates: null,
  destinationCoordinates: null,
  estimatedDuration: null,
  routeGeometry: null,
  routingProvider: null,
  routeCalculatedAt: null
};

const RECOVERABLE_ROUTING_FALLBACK_CODES = new Set([
  'ROUTING_UNAVAILABLE',
  'ROUTING_TIMEOUT',
  'ROUTING_RATE_LIMITED'
]);

/**
 * Derive verified OSRM route metadata when coordinates are provided, or preserve
 * manual planning compatibility (with null route geometry/duration/provider) when
 * coordinates are omitted or OSRM is unavailable and a manual distance was supplied.
 */
const resolveTripRouteMetadata = async ({
  sourceCoordinates,
  destinationCoordinates,
  plannedDistance
}) => {
  if (!sourceCoordinates || !destinationCoordinates) {
    return {
      ...EMPTY_ROUTE_METADATA,
      plannedDistance: plannedDistance !== undefined ? plannedDistance : 0
    };
  }

  try {
    const route = await calculateRoute({
      sourceLatitude: sourceCoordinates.latitude,
      sourceLongitude: sourceCoordinates.longitude,
      destinationLatitude: destinationCoordinates.latitude,
      destinationLongitude: destinationCoordinates.longitude
    });

    return {
      sourceCoordinates: route.sourceCoordinates,
      destinationCoordinates: route.destinationCoordinates,
      plannedDistance: route.distanceKm,
      estimatedDuration: route.durationMinutes,
      routeGeometry: route.geometry,
      routingProvider: route.provider,
      routeCalculatedAt: route.calculatedAt
    };
  } catch (error) {
    if (
      plannedDistance !== undefined &&
      RECOVERABLE_ROUTING_FALLBACK_CODES.has(error?.code)
    ) {
      return {
        ...EMPTY_ROUTE_METADATA,
        plannedDistance
      };
    }
    throw error;
  }
};

/**
 * Create a new Draft trip without altering vehicle or driver operational statuses.
 * @param {Object} tripData
 */
export const createTrip = async (tripData) => {
  await validateTripResources({
    vehicleId: tripData.vehicle,
    driverId: tripData.driver,
    cargoWeight: tripData.cargoWeight
  });

  const routeFields = await resolveTripRouteMetadata({
    sourceCoordinates: tripData.sourceCoordinates,
    destinationCoordinates: tripData.destinationCoordinates,
    plannedDistance: tripData.plannedDistance
  });

  try {
    const created = await Trip.create({
      source: tripData.source,
      destination: tripData.destination,
      vehicle: tripData.vehicle,
      driver: tripData.driver,
      cargoWeight: tripData.cargoWeight,
      ...routeFields,
      status: 'Draft'
    });

    return await getTripById(String(created._id));
  } catch (error) {
    handlePersistenceError(error);
  }
};

/**
 * Update editable fields on a Draft trip.
 * Revalidates cargo capacity and vehicle/driver eligibility against persisted MongoDB state.
 * Verifies/invalidates route metadata when locations or coordinates change.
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

  const targetVehicleId = updates.vehicle || String(existingTrip.vehicle);
  const targetDriverId = updates.driver || String(existingTrip.driver);
  const targetCargoWeight =
    updates.cargoWeight !== undefined ? updates.cargoWeight : existingTrip.cargoWeight;

  await validateTripResources({
    vehicleId: targetVehicleId,
    driverId: targetDriverId,
    cargoWeight: targetCargoWeight
  });

  const persistedUpdates = { ...updates };
  const sourceChanged =
    updates.source !== undefined && updates.source !== existingTrip.source;
  const destinationChanged =
    updates.destination !== undefined && updates.destination !== existingTrip.destination;
  const hasNewCoordinates =
    Boolean(updates.sourceCoordinates) && Boolean(updates.destinationCoordinates);
  const explicitlyClearedRoute =
    updates.sourceCoordinates === null && updates.destinationCoordinates === null;

  if (hasNewCoordinates) {
    const routeFields = await resolveTripRouteMetadata({
      sourceCoordinates: updates.sourceCoordinates,
      destinationCoordinates: updates.destinationCoordinates,
      plannedDistance: updates.plannedDistance
    });
    Object.assign(persistedUpdates, routeFields);
  } else if (explicitlyClearedRoute || sourceChanged || destinationChanged) {
    Object.assign(persistedUpdates, EMPTY_ROUTE_METADATA);
    if (updates.plannedDistance === undefined && existingTrip.routingProvider) {
      persistedUpdates.plannedDistance = 0;
    }
  } else if (updates.plannedDistance !== undefined && existingTrip.routingProvider) {
    // Manual distance override must not retain stale OSRM route geometry or provider attribution
    Object.assign(persistedUpdates, EMPTY_ROUTE_METADATA);
  }

  try {
    const updatedTrip = await Trip.findOneAndUpdate(
      { _id: id, status: 'Draft' },
      { $set: persistedUpdates },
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

    return attachDerivedTripTelemetry(updatedTrip);
  } catch (error) {
    handlePersistenceError(error);
  }
};

const isTransactionUnsupportedError = (error) => {
  const message = String(error?.message || '');
  return (
    error?.code === 20 ||
    error?.codeName === 'IllegalOperation' ||
    message.includes('Transaction numbers are only allowed on a replica set')
  );
};

const isTransactionConflictError = (error) => {
  return (
    error?.code === 112 ||
    error?.code === 11000 ||
    error?.codeName === 'WriteConflict' ||
    Boolean(error?.hasErrorLabel?.('TransientTransactionError'))
  );
};

/**
 * Atomically dispatch a Draft trip inside a MongoDB transaction session.
 * Revalidates vehicle, driver, and cargo capacity, acquires vehicle and driver
 * conditionally (Available -> On Trip), captures vehicle.odometer as initialOdometer,
 * and transitions the trip (Draft -> Dispatched) with dispatchedAt timestamp.
 *
 * Future maintenance activation must also use compatible conditional resource acquisition
 * (status: 'Available') to prevent concurrent dispatch/maintenance conflicts.
 *
 * @param {string} id
 */
export const dispatchTrip = async (id) => {
  const session = await mongoose.startSession();

  try {
    session.startTransaction();

    const trip = await Trip.findById(id).session(session).lean();
    if (!trip) {
      throw new AppError('Trip not found.', 404, 'TRIP_NOT_FOUND');
    }

    if (trip.status !== 'Draft') {
      throw new AppError(
        `Cannot dispatch trip while status is "${trip.status}". Only Draft trips can be dispatched.`,
        409,
        'TRIP_NOT_DISPATCHABLE'
      );
    }

    const { vehicle } = await validateTripResources({
      vehicleId: String(trip.vehicle),
      driverId: String(trip.driver),
      cargoWeight: trip.cargoWeight,
      session
    });

    const acquiredVehicle = await Vehicle.findOneAndUpdate(
      { _id: trip.vehicle, status: 'Available' },
      { $set: { status: 'On Trip' } },
      { new: true, runValidators: true, session }
    ).lean();

    if (!acquiredVehicle) {
      throw new AppError(
        'Assigned vehicle is no longer Available for dispatch.',
        409,
        'VEHICLE_CONFLICT'
      );
    }

    const acquiredDriver = await Driver.findOneAndUpdate(
      { _id: trip.driver, status: 'Available' },
      { $set: { status: 'On Trip' } },
      { new: true, runValidators: true, session }
    ).lean();

    if (!acquiredDriver) {
      throw new AppError(
        'Assigned driver is no longer Available for dispatch.',
        409,
        'DRIVER_CONFLICT'
      );
    }

    const dispatchedTrip = await Trip.findOneAndUpdate(
      { _id: id, status: 'Draft' },
      {
        $set: {
          status: 'Dispatched',
          initialOdometer: vehicle.odometer,
          dispatchedAt: new Date()
        }
      },
      { new: true, runValidators: true, session }
    )
      .populate('vehicle', VEHICLE_POPULATE_SELECT)
      .populate('driver', DRIVER_POPULATE_SELECT)
      .lean();

    if (!dispatchedTrip) {
      throw new AppError(
        'Trip could not be dispatched because its status changed concurrently.',
        409,
        'TRIP_NOT_DISPATCHABLE'
      );
    }

    await session.commitTransaction();
    return attachDerivedTripTelemetry(dispatchedTrip);
  } catch (error) {
    if (session.inTransaction()) {
      await session.abortTransaction();
    }

    if (error instanceof AppError) {
      throw error;
    }

    if (isTransactionUnsupportedError(error)) {
      throw new AppError(
        'Atomic trip dispatch requires a MongoDB deployment with transaction support (replica set or Atlas cluster).',
        500,
        'TRANSACTION_NOT_SUPPORTED'
      );
    }

    if (isTransactionConflictError(error)) {
      throw new AppError(
        'Dispatch conflicted with a concurrent update on the trip, vehicle, or driver. Please retry.',
        409,
        'DISPATCH_CONFLICT'
      );
    }

    handlePersistenceError(error);
  } finally {
    await session.endSession();
  }
};

const resolveVehicleReleaseStatus = (currentStatus, hasActiveMaintenance) => {
  if (currentStatus === 'Retired' || currentStatus === 'In Shop') {
    return currentStatus;
  }
  if (currentStatus === 'On Trip') {
    return hasActiveMaintenance ? 'In Shop' : 'Available';
  }
  throw new AppError(
    `Vehicle state is inconsistent: expected On Trip for a Dispatched trip, but found "${currentStatus}".`,
    409,
    'VEHICLE_STATE_INCONSISTENT'
  );
};

const resolveDriverReleaseStatus = (currentStatus, licenseExpiryDate) => {
  if (currentStatus === 'Suspended' || currentStatus === 'Off Duty') {
    return currentStatus;
  }
  if (currentStatus === 'On Trip') {
    const compliance = evaluateLicenseCompliance(licenseExpiryDate);
    return compliance.isLicenseExpired ? 'Off Duty' : 'Available';
  }
  throw new AppError(
    `Driver state is inconsistent: expected On Trip for a Dispatched trip, but found "${currentStatus}".`,
    409,
    'DRIVER_STATE_INCONSISTENT'
  );
};

/**
 * Shared transactional helper to validate odometer progression, check conflicting active
 * assignments, update vehicle odometer, and safely release vehicle & driver.
 */
const validateAndReleaseTripResourcesInSession = async ({
  tripId,
  trip,
  resolveOdometer,
  session
}) => {
  const [
    vehicle,
    driver,
    otherDispatchedVehicleTrip,
    otherDispatchedDriverTrip,
    activeMaintenance
  ] = await Promise.all([
    Vehicle.findById(trip.vehicle).session(session).lean(),
    Driver.findById(trip.driver).session(session).lean(),
    Trip.exists({ _id: { $ne: tripId }, vehicle: trip.vehicle, status: 'Dispatched' }).session(session),
    Trip.exists({ _id: { $ne: tripId }, driver: trip.driver, status: 'Dispatched' }).session(session),
    MaintenanceLog.exists({
      vehicle: trip.vehicle,
      status: { $in: ACTIVE_MAINTENANCE_STATUSES }
    }).session(session)
  ]);

  if (!vehicle) {
    throw new AppError('Assigned vehicle not found.', 404, 'VEHICLE_NOT_FOUND');
  }

  if (!driver) {
    throw new AppError('Assigned driver not found.', 404, 'DRIVER_NOT_FOUND');
  }

  const finalOdometer = resolveOdometer(trip, vehicle);

  if (
    typeof trip.initialOdometer === 'number' &&
    Number.isFinite(trip.initialOdometer) &&
    finalOdometer < trip.initialOdometer
  ) {
    throw new AppError(
      `Final odometer (${finalOdometer} km) cannot be below trip initial odometer (${trip.initialOdometer} km).`,
      400,
      'INVALID_ODOMETER'
    );
  }

  if (finalOdometer < vehicle.odometer) {
    throw new AppError(
      `Final odometer (${finalOdometer} km) cannot decrease current vehicle odometer (${vehicle.odometer} km).`,
      400,
      'INVALID_ODOMETER'
    );
  }

  if (otherDispatchedVehicleTrip) {
    throw new AppError(
      'Cannot release vehicle because it is assigned to another active dispatched trip.',
      409,
      'VEHICLE_CONFLICT'
    );
  }

  if (otherDispatchedDriverTrip) {
    throw new AppError(
      'Cannot release driver because they are assigned to another active dispatched trip.',
      409,
      'DRIVER_CONFLICT'
    );
  }

  const nextVehicleStatus = resolveVehicleReleaseStatus(
    vehicle.status,
    Boolean(activeMaintenance)
  );
  const nextDriverStatus = resolveDriverReleaseStatus(
    driver.status,
    driver.licenseExpiryDate
  );

  const updatedVehicle = await Vehicle.findOneAndUpdate(
    { _id: trip.vehicle, status: vehicle.status, odometer: { $lte: finalOdometer } },
    { $set: { status: nextVehicleStatus, odometer: finalOdometer } },
    { new: true, runValidators: true, session }
  ).lean();

  if (!updatedVehicle) {
    throw new AppError(
      'Assigned vehicle odometer or status changed concurrently. Please retry.',
      409,
      'VEHICLE_CONFLICT'
    );
  }

  const updatedDriver = await Driver.findOneAndUpdate(
    { _id: trip.driver, status: driver.status },
    { $set: { status: nextDriverStatus } },
    { new: true, runValidators: true, session }
  ).lean();

  if (!updatedDriver) {
    throw new AppError(
      'Assigned driver status changed concurrently. Please retry.',
      409,
      'DRIVER_CONFLICT'
    );
  }

  const actualDistance =
    typeof trip.initialOdometer === 'number' && Number.isFinite(trip.initialOdometer)
      ? finalOdometer - trip.initialOdometer
      : null;

  return { finalOdometer, actualDistance };
};

/**
 * Atomically complete a Dispatched trip inside a MongoDB transaction session.
 * Validates finalOdometer against initialOdometer and current vehicle odometer,
 * updates vehicle odometer, safely releases vehicle and driver according to
 * maintenance/compliance/status rules, and transitions the trip to Completed.
 *
 * @param {string} id
 * @param {{ finalOdometer: number, fuelConsumed: number }} completionData
 */
export const completeTrip = async (id, { finalOdometer, fuelConsumed, actualRevenue }) => {
  const session = await mongoose.startSession();

  try {
    session.startTransaction();

    const trip = await Trip.findById(id).session(session).lean();
    if (!trip) {
      throw new AppError('Trip not found.', 404, 'TRIP_NOT_FOUND');
    }

    if (trip.status !== 'Dispatched') {
      throw new AppError(
        `Cannot complete trip while status is "${trip.status}". Only Dispatched trips can be completed.`,
        409,
        'TRIP_NOT_COMPLETABLE'
      );
    }

    const { actualDistance } = await validateAndReleaseTripResourcesInSession({
      tripId: id,
      trip,
      resolveOdometer: () => finalOdometer,
      session
    });

    const completionFields = {
      status: 'Completed',
      finalOdometer,
      actualDistance,
      fuelConsumed,
      completedAt: new Date()
    };
    if (actualRevenue !== undefined) {
      completionFields.actualRevenue = actualRevenue;
    }

    const completedTrip = await Trip.findOneAndUpdate(
      { _id: id, status: 'Dispatched' },
      {
        $set: completionFields
      },
      { new: true, runValidators: true, session }
    )
      .populate('vehicle', VEHICLE_POPULATE_SELECT)
      .populate('driver', DRIVER_POPULATE_SELECT)
      .lean();

    if (!completedTrip) {
      throw new AppError(
        'Trip could not be completed because its status changed concurrently.',
        409,
        'TRIP_NOT_COMPLETABLE'
      );
    }

    await session.commitTransaction();
    return attachDerivedTripTelemetry(completedTrip);
  } catch (error) {
    if (session.inTransaction()) {
      await session.abortTransaction();
    }

    if (error instanceof AppError) {
      throw error;
    }

    if (isTransactionUnsupportedError(error)) {
      throw new AppError(
        'Atomic trip completion requires a MongoDB deployment with transaction support (replica set or Atlas cluster).',
        500,
        'TRANSACTION_NOT_SUPPORTED'
      );
    }

    if (isTransactionConflictError(error)) {
      throw new AppError(
        'Trip completion conflicted with a concurrent update on the trip, vehicle, or driver. Please retry.',
        409,
        'COMPLETION_CONFLICT'
      );
    }

    handlePersistenceError(error);
  } finally {
    await session.endSession();
  }
};

/**
 * Cancel a Draft or Dispatched trip while preserving history.
 * - Draft cancellation updates only the trip (never touches vehicle/driver statuses or odometer).
 * - Dispatched cancellation executes inside a MongoDB transaction, requires resolved odometer
 *   (explicit finalOdometer + fuelConsumed, or explicit noMovementOccurred: true matching initialOdometer),
 *   and safely releases vehicle and driver.
 *
 * @param {string} id
 * @param {{ cancellationReason: string, finalOdometer?: number, fuelConsumed?: number, noMovementOccurred?: boolean }} cancelData
 */
export const cancelTrip = async (
  id,
  { cancellationReason, finalOdometer, fuelConsumed, noMovementOccurred }
) => {
  const existingTrip = await Trip.findById(id).lean();
  if (!existingTrip) {
    throw new AppError('Trip not found.', 404, 'TRIP_NOT_FOUND');
  }

  if (existingTrip.status === 'Completed' || existingTrip.status === 'Cancelled') {
    throw new AppError(
      `Cannot cancel trip while status is "${existingTrip.status}".`,
      409,
      'TRIP_NOT_CANCELLABLE'
    );
  }

  if (existingTrip.status === 'Draft') {
    if (
      finalOdometer !== undefined ||
      fuelConsumed !== undefined ||
      noMovementOccurred !== undefined
    ) {
      throw new AppError(
        'Draft trips have not been dispatched and cannot record odometer or fuel values on cancellation.',
        400,
        'VALIDATION_ERROR'
      );
    }

    const cancelledDraft = await Trip.findOneAndUpdate(
      { _id: id, status: 'Draft' },
      {
        $set: {
          status: 'Cancelled',
          cancellationReason,
          cancelledAt: new Date()
        }
      },
      { new: true, runValidators: true }
    )
      .populate('vehicle', VEHICLE_POPULATE_SELECT)
      .populate('driver', DRIVER_POPULATE_SELECT)
      .lean();

    if (!cancelledDraft) {
      throw new AppError(
        'Trip could not be cancelled as Draft because its status changed concurrently.',
        409,
        'TRIP_NOT_CANCELLABLE'
      );
    }

    return attachDerivedTripTelemetry(cancelledDraft);
  }

  // Dispatched trip cancellation requires atomic transaction & resolved odometer
  const session = await mongoose.startSession();

  try {
    session.startTransaction();

    const trip = await Trip.findById(id).session(session).lean();
    if (!trip) {
      throw new AppError('Trip not found.', 404, 'TRIP_NOT_FOUND');
    }

    if (trip.status !== 'Dispatched') {
      throw new AppError(
        `Cannot cancel trip while status is "${trip.status}".`,
        409,
        'TRIP_NOT_CANCELLABLE'
      );
    }

    const resolveCancelOdometer = (currentTrip, currentVehicle) => {
      if (finalOdometer !== undefined) {
        return finalOdometer;
      }

      if (noMovementOccurred === true) {
        if (
          typeof currentTrip.initialOdometer !== 'number' ||
          !Number.isFinite(currentTrip.initialOdometer) ||
          currentVehicle.odometer !== currentTrip.initialOdometer
        ) {
          throw new AppError(
            'Cannot confirm zero movement because vehicle odometer differs from trip initial odometer or initial odometer is unavailable. Supply finalOdometer instead.',
            409,
            'ODOMETER_MISMATCH'
          );
        }
        return currentTrip.initialOdometer;
      }

      throw new AppError(
        'Cancelling a Dispatched trip requires either finalOdometer and fuelConsumed, or explicit confirmation noMovementOccurred: true.',
        400,
        'ODOMETER_RESOLUTION_REQUIRED'
      );
    };

    const { finalOdometer: resolvedOdometer, actualDistance } =
      await validateAndReleaseTripResourcesInSession({
        tripId: id,
        trip,
        resolveOdometer: resolveCancelOdometer,
        session
      });

    const resolvedFuel = fuelConsumed !== undefined ? fuelConsumed : 0;

    const cancelledTrip = await Trip.findOneAndUpdate(
      { _id: id, status: 'Dispatched' },
      {
        $set: {
          status: 'Cancelled',
          cancellationReason,
          cancelledAt: new Date(),
          finalOdometer: resolvedOdometer,
          actualDistance,
          fuelConsumed: resolvedFuel
        }
      },
      { new: true, runValidators: true, session }
    )
      .populate('vehicle', VEHICLE_POPULATE_SELECT)
      .populate('driver', DRIVER_POPULATE_SELECT)
      .lean();

    if (!cancelledTrip) {
      throw new AppError(
        'Trip could not be cancelled because its status changed concurrently.',
        409,
        'TRIP_NOT_CANCELLABLE'
      );
    }

    await session.commitTransaction();
    return attachDerivedTripTelemetry(cancelledTrip);
  } catch (error) {
    if (session.inTransaction()) {
      await session.abortTransaction();
    }

    if (error instanceof AppError) {
      throw error;
    }

    if (isTransactionUnsupportedError(error)) {
      throw new AppError(
        'Atomic trip cancellation requires a MongoDB deployment with transaction support (replica set or Atlas cluster).',
        500,
        'TRANSACTION_NOT_SUPPORTED'
      );
    }

    if (isTransactionConflictError(error)) {
      throw new AppError(
        'Trip cancellation conflicted with a concurrent update on the trip, vehicle, or driver. Please retry.',
        409,
        'CANCELLATION_CONFLICT'
      );
    }

    handlePersistenceError(error);
  } finally {
    await session.endSession();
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

/**
 * Reusable vehicle dispatch-eligibility evaluator.
 * Lookup is not a reservation; future dispatch must revalidate atomically.
 *
 * @param {string | Object} vehicleOrId
 * @param {{ cargoWeight?: number }} [options]
 * @returns {Promise<{ eligible: boolean, vehicle: Object | null, reasons: string[], code?: string }>}
 */
export const validateVehicleEligibility = async (vehicleOrId, { cargoWeight } = {}) => {
  const isObject = Boolean(vehicleOrId) && typeof vehicleOrId === 'object' && vehicleOrId._id;
  const vehicleId = isObject ? String(vehicleOrId._id) : String(vehicleOrId);

  const [vehicle, dispatchedTrip, activeMaintenance] = await Promise.all([
    isObject ? Promise.resolve(vehicleOrId) : Vehicle.findById(vehicleId).lean(),
    Trip.exists({ vehicle: vehicleId, status: 'Dispatched' }),
    MaintenanceLog.exists({
      vehicle: vehicleId,
      status: { $in: ACTIVE_MAINTENANCE_STATUSES }
    })
  ]);

  if (!vehicle) {
    return {
      eligible: false,
      vehicle: null,
      code: 'VEHICLE_NOT_FOUND',
      reasons: ['Vehicle record does not exist.']
    };
  }

  const reasons = [];

  if (vehicle.status !== 'Available') {
    reasons.push(`Vehicle status "${vehicle.status}" is not Available.`);
  }

  if (dispatchedTrip) {
    reasons.push('Vehicle is assigned to a conflicting dispatched trip.');
  }

  if (activeMaintenance) {
    reasons.push('Vehicle has active in-progress maintenance.');
  }

  if (cargoWeight !== undefined && vehicle.maxLoadCapacity < cargoWeight) {
    reasons.push(
      `Vehicle capacity (${vehicle.maxLoadCapacity} kg) is below required cargo weight (${cargoWeight} kg).`
    );
  }

  if (reasons.length > 0) {
    return {
      eligible: false,
      vehicle,
      code: 'VEHICLE_NOT_ELIGIBLE',
      reasons
    };
  }

  return {
    eligible: true,
    vehicle,
    reasons: []
  };
};

/**
 * Reusable driver dispatch-eligibility evaluator reusing centralized compliance utilities.
 * Lookup is not a reservation; future dispatch must revalidate atomically.
 *
 * @param {string | Object} driverOrId
 * @param {{ referenceDate?: Date }} [options]
 * @returns {Promise<{ eligible: boolean, driver: Object | null, reasons: string[], compliance: Object | null, code?: string }>}
 */
export const validateDriverEligibility = async (
  driverOrId,
  { referenceDate = new Date() } = {}
) => {
  const isObject = Boolean(driverOrId) && typeof driverOrId === 'object' && driverOrId._id;
  const driverId = isObject ? String(driverOrId._id) : String(driverOrId);

  const [driver, dispatchedTrip] = await Promise.all([
    isObject ? Promise.resolve(driverOrId) : Driver.findById(driverId).lean(),
    Trip.exists({ driver: driverId, status: 'Dispatched' })
  ]);

  const evaluation = evaluateDriverEligibility(driver, referenceDate, {
    hasActiveTrip: Boolean(dispatchedTrip)
  });

  return {
    driver: driver || null,
    ...evaluation
  };
};

/**
 * Retrieve vehicles eligible for trip assignment using batched conflict queries.
 * Does not reserve vehicles or modify vehicle status.
 * @param {Object} queryOptions
 */
export const getEligibleVehicles = async (queryOptions = {}) => {
  const {
    cargoWeight,
    type,
    search,
    page = 1,
    limit = 10
  } = queryOptions;

  const [dispatchedVehicleIds, maintenanceVehicleIds] = await Promise.all([
    Trip.distinct('vehicle', { status: 'Dispatched' }),
    MaintenanceLog.distinct('vehicle', { status: { $in: ACTIVE_MAINTENANCE_STATUSES } })
  ]);

  const excludedIds = Array.from(
    new Set([
      ...dispatchedVehicleIds.map((id) => String(id)),
      ...maintenanceVehicleIds.map((id) => String(id))
    ])
  );

  const filter = {
    status: 'Available'
  };

  if (excludedIds.length > 0) {
    filter._id = { $nin: excludedIds };
  }

  if (type) {
    filter.type = type;
  }

  if (cargoWeight !== undefined) {
    filter.maxLoadCapacity = { $gte: cargoWeight };
  }

  if (search) {
    const searchRegex = new RegExp(search, 'i');
    filter.$or = [
      { registrationNumber: searchRegex },
      { model: searchRegex }
    ];
  }

  const skip = (page - 1) * limit;

  const [vehicles, totalRecords] = await Promise.all([
    Vehicle.find(filter)
      .select(ELIGIBLE_VEHICLE_SELECT)
      .sort({ registrationNumber: 1, _id: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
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
 * Retrieve drivers eligible for trip assignment using batched conflict queries
 * and centralized licence expiry rules.
 * Does not reserve drivers or modify driver status.
 * @param {Object} queryOptions
 */
export const getEligibleDrivers = async (queryOptions = {}) => {
  const {
    search,
    licenseCategory,
    page = 1,
    limit = 10
  } = queryOptions;

  const referenceDate = new Date();
  const dispatchedDriverIds = await Trip.distinct('driver', { status: 'Dispatched' });

  const filter = {
    status: 'Available',
    ...buildNonExpiredLicenseFilter(referenceDate)
  };

  if (dispatchedDriverIds.length > 0) {
    filter._id = { $nin: dispatchedDriverIds };
  }

  if (licenseCategory) {
    filter.licenseCategory = licenseCategory;
  }

  if (search) {
    const searchRegex = new RegExp(search, 'i');
    filter.$or = [
      { name: searchRegex },
      { licenseNumber: searchRegex }
    ];
  }

  const skip = (page - 1) * limit;

  const [drivers, totalRecords] = await Promise.all([
    Driver.find(filter)
      .select(ELIGIBLE_DRIVER_SELECT)
      .sort({ name: 1, _id: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Driver.countDocuments(filter)
  ]);

  const totalPages = totalRecords === 0 ? 0 : Math.ceil(totalRecords / limit);

  return {
    drivers,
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
