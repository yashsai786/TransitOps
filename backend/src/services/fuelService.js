import FuelLog from '../models/FuelLog.js';
import Vehicle from '../models/Vehicle.js';
import Trip from '../models/Trip.js';
import { AppError } from '../utils/AppError.js';

const VEHICLE_POPULATE_SELECT = 'registrationNumber model type';
const TRIP_POPULATE_SELECT = 'source destination status';

const handlePersistenceError = (error) => {
  if (error?.name === 'ValidationError') {
    const firstMessage =
      Object.values(error.errors || {})[0]?.message || 'Invalid fuel log data.';
    throw new AppError(firstMessage, 400, 'VALIDATION_ERROR');
  }

  if (error?.name === 'CastError') {
    throw new AppError('Invalid fuel log, vehicle, or trip identifier format.', 400, 'VALIDATION_ERROR');
  }

  throw error;
};

/**
 * Verify vehicle exists and, if a trip is referenced, verify the trip exists
 * and belongs to the selected vehicle.
 */
const validateFuelReferences = async ({ vehicleId, tripId }) => {
  const vehicle = await Vehicle.findById(vehicleId)
    .select('registrationNumber model type status')
    .lean();

  if (!vehicle) {
    throw new AppError('Referenced vehicle not found.', 404, 'VEHICLE_NOT_FOUND');
  }

  if (tripId) {
    const trip = await Trip.findById(tripId).select('vehicle status').lean();
    if (!trip) {
      throw new AppError('Referenced trip not found.', 404, 'TRIP_NOT_FOUND');
    }

    if (String(trip.vehicle) !== String(vehicle._id)) {
      throw new AppError(
        'Referenced trip does not belong to the selected vehicle.',
        409,
        'TRIP_VEHICLE_MISMATCH'
      );
    }
  }

  return vehicle;
};

/**
 * Retrieve fuel logs with search (by vehicle registration/model), filtering, sorting,
 * database-level pagination, and populated vehicle & optional trip details.
 */
export const getAllFuelLogs = async (queryOptions = {}) => {
  const {
    search,
    vehicleId,
    tripId,
    startDate,
    endDate,
    page = 1,
    limit = 10,
    sortBy = 'date',
    sortOrder = 'desc'
  } = queryOptions;

  const filter = {};

  if (vehicleId) {
    filter.vehicle = vehicleId;
  }

  if (tripId) {
    filter.trip = tripId;
  }

  if (startDate || endDate) {
    filter.date = {};
    if (startDate) {
      filter.date.$gte = startDate;
    }
    if (endDate) {
      filter.date.$lte = endDate;
    }
  }

  if (search) {
    const searchRegex = new RegExp(search, 'i');
    const matchingVehicles = await Vehicle.find({
      $or: [
        { registrationNumber: searchRegex },
        { model: searchRegex }
      ]
    })
      .select('_id')
      .lean();

    const matchingIds = matchingVehicles.map((v) => v._id);

    if (matchingIds.length === 0) {
      return {
        fuelLogs: [],
        pagination: {
          page,
          limit,
          totalRecords: 0,
          totalPages: 0,
          hasNextPage: false,
          hasPrevPage: false
        }
      };
    }

    if (filter.vehicle) {
      const requestedId = String(filter.vehicle);
      const matchesRequested = matchingIds.some((id) => String(id) === requestedId);
      if (!matchesRequested) {
        return {
          fuelLogs: [],
          pagination: {
            page,
            limit,
            totalRecords: 0,
            totalPages: 0,
            hasNextPage: false,
            hasPrevPage: false
          }
        };
      }
    } else {
      filter.vehicle = { $in: matchingIds };
    }
  }

  const direction = sortOrder === 'asc' ? 1 : -1;
  const sort = { [sortBy]: direction, _id: direction };
  const skip = (page - 1) * limit;

  const [fuelLogs, totalRecords] = await Promise.all([
    FuelLog.find(filter)
      .populate('vehicle', VEHICLE_POPULATE_SELECT)
      .populate('trip', TRIP_POPULATE_SELECT)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    FuelLog.countDocuments(filter)
  ]);

  const totalPages = totalRecords === 0 ? 0 : Math.ceil(totalRecords / limit);

  return {
    fuelLogs,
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
 * Retrieve a single fuel log by ObjectId with populated vehicle and optional trip details.
 */
export const getFuelLogById = async (id) => {
  const fuelLog = await FuelLog.findById(id)
    .populate('vehicle', VEHICLE_POPULATE_SELECT)
    .populate('trip', TRIP_POPULATE_SELECT)
    .lean();

  if (!fuelLog) {
    throw new AppError('Fuel log record not found.', 404, 'FUEL_LOG_NOT_FOUND');
  }

  return fuelLog;
};

/**
 * Create a new FuelLog purchase record (with optional Idempotency-Key support).
 * Never mutates Trip.fuelConsumed, Vehicle.odometer, or operational statuses.
 */
export const createFuelLog = async (data, { idempotencyKey } = {}) => {
  if (idempotencyKey) {
    const existing = await FuelLog.findOne({ idempotencyKey })
      .populate('vehicle', VEHICLE_POPULATE_SELECT)
      .populate('trip', TRIP_POPULATE_SELECT)
      .lean();

    if (existing) {
      return {
        fuelLog: existing,
        idempotentReplay: true
      };
    }
  }

  await validateFuelReferences({
    vehicleId: data.vehicle,
    tripId: data.trip
  });

  try {
    const created = await FuelLog.create({
      vehicle: data.vehicle,
      trip: data.trip || null,
      liters: data.liters,
      cost: data.cost,
      date: data.date,
      ...(idempotencyKey ? { idempotencyKey } : {})
    });

    const populated = await getFuelLogById(String(created._id));
    return {
      fuelLog: populated,
      idempotentReplay: false
    };
  } catch (error) {
    if (error?.code === 11000 && idempotencyKey) {
      const existing = await FuelLog.findOne({ idempotencyKey })
        .populate('vehicle', VEHICLE_POPULATE_SELECT)
        .populate('trip', TRIP_POPULATE_SELECT)
        .lean();
      if (existing) {
        return {
          fuelLog: existing,
          idempotentReplay: true
        };
      }
    }
    handlePersistenceError(error);
  }
};

/**
 * Update an existing FuelLog record while preserving vehicle-trip integrity.
 * Never alters Trip.fuelConsumed, Vehicle.odometer, or trip operational metrics.
 */
export const updateFuelLog = async (id, updates) => {
  const existing = await FuelLog.findById(id).lean();
  if (!existing) {
    throw new AppError('Fuel log record not found.', 404, 'FUEL_LOG_NOT_FOUND');
  }

  const targetVehicleId = updates.vehicle || String(existing.vehicle);
  const targetTripId =
    updates.trip !== undefined
      ? updates.trip
      : existing.trip
        ? String(existing.trip)
        : null;

  await validateFuelReferences({
    vehicleId: targetVehicleId,
    tripId: targetTripId
  });

  try {
    const updated = await FuelLog.findByIdAndUpdate(
      id,
      { $set: updates },
      { new: true, runValidators: true }
    )
      .populate('vehicle', VEHICLE_POPULATE_SELECT)
      .populate('trip', TRIP_POPULATE_SELECT)
      .lean();

    if (!updated) {
      throw new AppError('Fuel log record not found.', 404, 'FUEL_LOG_NOT_FOUND');
    }

    return updated;
  } catch (error) {
    handlePersistenceError(error);
  }
};

/**
 * Delete a FuelLog purchase record without deleting or modifying vehicles, trips, or expenses.
 */
export const deleteFuelLog = async (id) => {
  const deleted = await FuelLog.findByIdAndDelete(id)
    .populate('vehicle', VEHICLE_POPULATE_SELECT)
    .populate('trip', TRIP_POPULATE_SELECT)
    .lean();

  if (!deleted) {
    throw new AppError('Fuel log record not found.', 404, 'FUEL_LOG_NOT_FOUND');
  }

  return deleted;
};
