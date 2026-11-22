import mongoose from 'mongoose';
import MaintenanceLog from '../models/MaintenanceLog.js';
import Vehicle from '../models/Vehicle.js';
import Trip from '../models/Trip.js';
import Expense from '../models/Expense.js';
import { AppError } from '../utils/AppError.js';

const VEHICLE_POPULATE_SELECT = 'registrationNumber model type status odometer';

const handlePersistenceError = (error) => {
  if (error?.name === 'ValidationError') {
    const firstMessage =
      Object.values(error.errors || {})[0]?.message || 'Invalid maintenance data.';
    throw new AppError(firstMessage, 400, 'VALIDATION_ERROR');
  }

  if (error?.name === 'CastError') {
    throw new AppError('Invalid maintenance or vehicle identifier format.', 400, 'VALIDATION_ERROR');
  }

  throw error;
};

const ensureSchedulableVehicle = async (vehicleId) => {
  const vehicle = await Vehicle.findById(vehicleId)
    .select('registrationNumber status')
    .lean();

  if (!vehicle) {
    throw new AppError('Assigned vehicle not found.', 404, 'VEHICLE_NOT_FOUND');
  }

  if (vehicle.status === 'Retired') {
    throw new AppError(
      `Cannot schedule maintenance for retired vehicle "${vehicle.registrationNumber}".`,
      409,
      'VEHICLE_RETIRED'
    );
  }

  return vehicle;
};

/**
 * Retrieve maintenance logs with search, filtering, sorting, pagination, and populated vehicle info.
 */
export const getAllMaintenanceLogs = async (queryOptions = {}) => {
  const {
    search,
    status,
    vehicleId,
    maintenanceType,
    startDate,
    endDate,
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

  if (maintenanceType) {
    filter.maintenanceType = maintenanceType;
  }

  if (startDate || endDate) {
    filter.startDate = {};
    if (startDate) {
      filter.startDate.$gte = startDate;
    }
    if (endDate) {
      filter.startDate.$lte = endDate;
    }
  }

  if (search) {
    const searchRegex = new RegExp(search, 'i');
    filter.$or = [
      { maintenanceType: searchRegex },
      { description: searchRegex }
    ];
  }

  const direction = sortOrder === 'asc' ? 1 : -1;
  const sort = { [sortBy]: direction, _id: direction };
  const skip = (page - 1) * limit;

  const [maintenanceLogs, totalRecords] = await Promise.all([
    MaintenanceLog.find(filter)
      .populate('vehicle', VEHICLE_POPULATE_SELECT)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    MaintenanceLog.countDocuments(filter)
  ]);

  const totalPages = totalRecords === 0 ? 0 : Math.ceil(totalRecords / limit);

  return {
    maintenanceLogs,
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
 * Retrieve a single maintenance log by ObjectId with populated vehicle details.
 */
export const getMaintenanceLogById = async (id) => {
  const maintenanceLog = await MaintenanceLog.findById(id)
    .populate('vehicle', VEHICLE_POPULATE_SELECT)
    .lean();

  if (!maintenanceLog) {
    throw new AppError('Maintenance record not found.', 404, 'MAINTENANCE_NOT_FOUND');
  }

  return maintenanceLog;
};

/**
 * Create a new Scheduled maintenance record without altering vehicle status.
 */
export const createMaintenanceLog = async (data) => {
  await ensureSchedulableVehicle(data.vehicle);

  try {
    const created = await MaintenanceLog.create({
      vehicle: data.vehicle,
      maintenanceType: data.maintenanceType,
      description: data.description,
      cost: data.cost,
      startDate: data.startDate,
      completionDate: null,
      status: 'Scheduled'
    });

    return await getMaintenanceLogById(String(created._id));
  } catch (error) {
    handlePersistenceError(error);
  }
};

/**
 * Update editable fields on a Scheduled maintenance record.
 * Rejects edits to In Progress, Completed, or Cancelled records with 409 Conflict.
 */
export const updateMaintenanceLog = async (id, updates) => {
  const existing = await MaintenanceLog.findById(id).lean();
  if (!existing) {
    throw new AppError('Maintenance record not found.', 404, 'MAINTENANCE_NOT_FOUND');
  }

  if (existing.status !== 'Scheduled') {
    throw new AppError(
      `Cannot edit maintenance record while status is "${existing.status}". Only Scheduled records can be updated.`,
      409,
      'MAINTENANCE_NOT_EDITABLE'
    );
  }

  if (updates.vehicle) {
    await ensureSchedulableVehicle(updates.vehicle);
  }

  try {
    const updated = await MaintenanceLog.findOneAndUpdate(
      { _id: id, status: 'Scheduled' },
      { $set: updates },
      { new: true, runValidators: true }
    )
      .populate('vehicle', VEHICLE_POPULATE_SELECT)
      .lean();

    if (!updated) {
      throw new AppError(
        'Maintenance record could not be updated because its status changed concurrently.',
        409,
        'MAINTENANCE_NOT_EDITABLE'
      );
    }

    return updated;
  } catch (error) {
    handlePersistenceError(error);
  }
};

/**
 * Safely delete an unused Scheduled maintenance record.
 * Prohibits deletion of In Progress, Completed, or Cancelled records with 409 Conflict.
 */
export const deleteMaintenanceLog = async (id) => {
  const existing = await MaintenanceLog.findById(id).lean();
  if (!existing) {
    throw new AppError('Maintenance record not found.', 404, 'MAINTENANCE_NOT_FOUND');
  }

  if (existing.status !== 'Scheduled') {
    throw new AppError(
      `Cannot delete maintenance record with status "${existing.status}". Only Scheduled records can be deleted.`,
      409,
      'MAINTENANCE_NOT_DELETABLE'
    );
  }

  const deleted = await MaintenanceLog.findOneAndDelete({
    _id: id,
    status: 'Scheduled'
  })
    .populate('vehicle', VEHICLE_POPULATE_SELECT)
    .lean();

  if (!deleted) {
    throw new AppError(
      'Maintenance record could not be deleted because its status changed concurrently.',
      409,
      'MAINTENANCE_NOT_DELETABLE'
    );
  }

  return deleted;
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
    error?.codeName === 'WriteConflict' ||
    Boolean(error?.hasErrorLabel?.('TransientTransactionError'))
  );
};

const handleLifecycleTransactionError = (error, actionLabel) => {
  if (error instanceof AppError) {
    throw error;
  }

  if (error?.code === 11000) {
    if (error?.keyPattern?.sourceId || error?.keyPattern?.sourceType) {
      throw new AppError(
        'A maintenance expense already exists for this work order.',
        409,
        'DUPLICATE_MAINTENANCE_EXPENSE'
      );
    }
    throw new AppError(
      'Vehicle already has an active In Progress maintenance work order.',
      409,
      'ACTIVE_MAINTENANCE_EXISTS'
    );
  }

  if (isTransactionUnsupportedError(error)) {
    throw new AppError(
      `Atomic maintenance ${actionLabel} requires a MongoDB deployment with transaction support (replica set or Atlas cluster).`,
      500,
      'TRANSACTION_NOT_SUPPORTED'
    );
  }

  if (isTransactionConflictError(error)) {
    throw new AppError(
      `Maintenance ${actionLabel} conflicted with a concurrent update. Please retry.`,
      409,
      'MAINTENANCE_CONFLICT'
    );
  }

  handlePersistenceError(error);
};

const verifySafeVehicleReleaseFromShop = async ({ vehicleId, excludeMaintenanceId, session }) => {
  const [vehicle, dispatchedTrip, otherActiveMaintenance] = await Promise.all([
    Vehicle.findById(vehicleId).session(session).lean(),
    Trip.exists({ vehicle: vehicleId, status: 'Dispatched' }).session(session),
    MaintenanceLog.exists({
      vehicle: vehicleId,
      status: 'In Progress',
      _id: { $ne: excludeMaintenanceId }
    }).session(session)
  ]);

  if (!vehicle) {
    throw new AppError('Assigned vehicle not found.', 404, 'VEHICLE_NOT_FOUND');
  }

  if (vehicle.status === 'Retired') {
    throw new AppError(
      'Cannot release a Retired vehicle back to Available.',
      409,
      'VEHICLE_RETIRED'
    );
  }

  if (vehicle.status !== 'In Shop') {
    throw new AppError(
      `Vehicle state is inconsistent: expected In Shop for active maintenance, but found "${vehicle.status}".`,
      409,
      'VEHICLE_STATE_INCONSISTENT'
    );
  }

  if (dispatchedTrip) {
    throw new AppError(
      'Cannot release vehicle to Available because it has a conflicting Dispatched trip.',
      409,
      'ACTIVE_TRIP_EXISTS'
    );
  }

  if (otherActiveMaintenance) {
    throw new AppError(
      'Cannot release vehicle to Available because another In Progress maintenance record exists.',
      409,
      'ACTIVE_MAINTENANCE_EXISTS'
    );
  }

  return vehicle;
};

/**
 * Synchronize finalized positive maintenance expenditure into Expense inside the active transaction.
 * Zero-cost maintenance (amount === 0) intentionally creates no Expense record.
 */
const synchronizeMaintenanceExpense = async ({
  maintenanceLog,
  actualCost,
  recognitionDate,
  session
}) => {
  const roundedAmount = Math.round(actualCost * 100) / 100;
  if (!Number.isFinite(roundedAmount) || roundedAmount <= 0) {
    return null;
  }

  const vehicleId = maintenanceLog.vehicle?._id || maintenanceLog.vehicle;
  const existingExpense = await Expense.findOne({
    sourceType: 'Maintenance',
    sourceId: maintenanceLog._id
  })
    .session(session)
    .lean();

  if (existingExpense) {
    if (
      existingExpense.amount !== roundedAmount ||
      String(existingExpense.vehicle) !== String(vehicleId)
    ) {
      throw new AppError(
        'A conflicting maintenance expense already exists for this work order.',
        409,
        'MAINTENANCE_EXPENSE_CONFLICT'
      );
    }
    return existingExpense;
  }

  const rawDescription = `${maintenanceLog.maintenanceType}: ${maintenanceLog.description}`.trim();
  const expenseDescription = rawDescription.slice(0, 500);

  const [createdExpense] = await Expense.create(
    [
      {
        vehicle: vehicleId,
        trip: null,
        category: 'Maintenance',
        amount: roundedAmount,
        description: expenseDescription,
        date: recognitionDate,
        sourceType: 'Maintenance',
        sourceId: maintenanceLog._id
      }
    ],
    { session }
  );

  return createdExpense.toObject();
};

/**
 * Atomically start a Scheduled maintenance record (Scheduled -> In Progress)
 * and acquire the assigned vehicle (Available -> In Shop) inside a MongoDB transaction.
 */
export const startMaintenanceLog = async (id) => {
  const session = await mongoose.startSession();

  try {
    session.startTransaction();

    const maintenance = await MaintenanceLog.findById(id).session(session).lean();
    if (!maintenance) {
      throw new AppError('Maintenance record not found.', 404, 'MAINTENANCE_NOT_FOUND');
    }

    if (maintenance.status !== 'Scheduled') {
      throw new AppError(
        `Cannot start maintenance while status is "${maintenance.status}". Only Scheduled records can be started.`,
        409,
        'MAINTENANCE_NOT_STARTABLE'
      );
    }

    const [vehicle, dispatchedTrip, otherActiveMaintenance] = await Promise.all([
      Vehicle.findById(maintenance.vehicle).session(session).lean(),
      Trip.exists({ vehicle: maintenance.vehicle, status: 'Dispatched' }).session(session),
      MaintenanceLog.exists({
        vehicle: maintenance.vehicle,
        status: 'In Progress',
        _id: { $ne: id }
      }).session(session)
    ]);

    if (!vehicle) {
      throw new AppError('Assigned vehicle not found.', 404, 'VEHICLE_NOT_FOUND');
    }

    if (vehicle.status === 'Retired') {
      throw new AppError('Cannot start maintenance on a Retired vehicle.', 409, 'VEHICLE_RETIRED');
    }

    if (vehicle.status === 'On Trip' || dispatchedTrip) {
      throw new AppError(
        'Cannot start maintenance while the assigned vehicle is On Trip or assigned to a Dispatched trip.',
        409,
        'VEHICLE_ON_TRIP'
      );
    }

    if (vehicle.status === 'In Shop' || otherActiveMaintenance) {
      throw new AppError(
        'Cannot start maintenance because the vehicle is already In Shop or has an active In Progress maintenance order.',
        409,
        'ACTIVE_MAINTENANCE_EXISTS'
      );
    }

    if (vehicle.status !== 'Available') {
      throw new AppError(
        `Vehicle must be Available to start maintenance, but found "${vehicle.status}".`,
        409,
        'VEHICLE_NOT_AVAILABLE'
      );
    }

    const acquiredVehicle = await Vehicle.findOneAndUpdate(
      { _id: maintenance.vehicle, status: 'Available' },
      { $set: { status: 'In Shop' } },
      { new: true, runValidators: true, session }
    ).lean();

    if (!acquiredVehicle) {
      throw new AppError(
        'Assigned vehicle is no longer Available for maintenance.',
        409,
        'VEHICLE_CONFLICT'
      );
    }

    const startedLog = await MaintenanceLog.findOneAndUpdate(
      { _id: id, status: 'Scheduled' },
      {
        $set: {
          status: 'In Progress',
          startedAt: new Date()
        }
      },
      { new: true, runValidators: true, session }
    )
      .populate('vehicle', VEHICLE_POPULATE_SELECT)
      .lean();

    if (!startedLog) {
      throw new AppError(
        'Maintenance record could not be started because its status changed concurrently.',
        409,
        'MAINTENANCE_NOT_STARTABLE'
      );
    }

    await session.commitTransaction();
    return startedLog;
  } catch (error) {
    if (session.inTransaction()) {
      await session.abortTransaction();
    }
    handleLifecycleTransactionError(error, 'activation');
  } finally {
    await session.endSession();
  }
};

/**
 * Atomically complete an In Progress maintenance record (In Progress -> Completed)
 * and safely release the vehicle (In Shop -> Available) inside a MongoDB transaction.
 */
export const completeMaintenanceLog = async (id, { cost, description }) => {
  const session = await mongoose.startSession();

  try {
    session.startTransaction();

    const maintenance = await MaintenanceLog.findById(id).session(session).lean();
    if (!maintenance) {
      throw new AppError('Maintenance record not found.', 404, 'MAINTENANCE_NOT_FOUND');
    }

    if (maintenance.status !== 'In Progress') {
      throw new AppError(
        `Cannot complete maintenance while status is "${maintenance.status}". Only In Progress records can be completed.`,
        409,
        'MAINTENANCE_NOT_COMPLETABLE'
      );
    }

    await verifySafeVehicleReleaseFromShop({
      vehicleId: maintenance.vehicle,
      excludeMaintenanceId: id,
      session
    });

    const completionTimestamp = new Date();
    const completedLog = await MaintenanceLog.findOneAndUpdate(
      { _id: id, status: 'In Progress' },
      {
        $set: {
          status: 'Completed',
          cost,
          ...(description !== undefined ? { description } : {}),
          completionDate: completionTimestamp
        }
      },
      { new: true, runValidators: true, session }
    )
      .populate('vehicle', VEHICLE_POPULATE_SELECT)
      .lean();

    if (!completedLog) {
      throw new AppError(
        'Maintenance record could not be completed because its status changed concurrently.',
        409,
        'MAINTENANCE_NOT_COMPLETABLE'
      );
    }

    const releasedVehicle = await Vehicle.findOneAndUpdate(
      { _id: maintenance.vehicle, status: 'In Shop' },
      { $set: { status: 'Available' } },
      { new: true, runValidators: true, session }
    ).lean();

    if (!releasedVehicle) {
      throw new AppError(
        'Assigned vehicle could not be released from In Shop concurrently.',
        409,
        'VEHICLE_STATE_INCONSISTENT'
      );
    }

    const synchronizedExpense = await synchronizeMaintenanceExpense({
      maintenanceLog: completedLog,
      actualCost: cost,
      recognitionDate: completionTimestamp,
      session
    });

    await session.commitTransaction();
    return {
      ...completedLog,
      vehicle: releasedVehicle
        ? {
            _id: releasedVehicle._id,
            registrationNumber: releasedVehicle.registrationNumber,
            model: releasedVehicle.model,
            type: releasedVehicle.type,
            status: releasedVehicle.status,
            odometer: releasedVehicle.odometer
          }
        : completedLog.vehicle,
      synchronizedExpense
    };
  } catch (error) {
    if (session.inTransaction()) {
      await session.abortTransaction();
    }
    handleLifecycleTransactionError(error, 'completion');
  } finally {
    await session.endSession();
  }
};

/**
 * Cancel a Scheduled or In Progress maintenance record.
 * - Scheduled cancellation updates only the maintenance record (never touches vehicle status).
 * - In Progress cancellation requires confirmSafeToReturn: true and executes atomically
 *   inside a MongoDB transaction to release the vehicle (In Shop -> Available).
 */
export const cancelMaintenanceLog = async (
  id,
  { cancellationReason, cost, confirmSafeToReturn }
) => {
  const existing = await MaintenanceLog.findById(id).lean();
  if (!existing) {
    throw new AppError('Maintenance record not found.', 404, 'MAINTENANCE_NOT_FOUND');
  }

  if (existing.status === 'Completed' || existing.status === 'Cancelled') {
    throw new AppError(
      `Cannot cancel maintenance while status is "${existing.status}".`,
      409,
      'MAINTENANCE_NOT_CANCELLABLE'
    );
  }

  if (existing.status === 'Scheduled') {
    if (cost !== undefined || confirmSafeToReturn !== undefined) {
      throw new AppError(
        'Scheduled maintenance has not started and cannot record incurred cost or return-to-service confirmation on cancellation.',
        400,
        'VALIDATION_ERROR'
      );
    }

    const cancelledScheduled = await MaintenanceLog.findOneAndUpdate(
      { _id: id, status: 'Scheduled' },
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
      .lean();

    if (!cancelledScheduled) {
      throw new AppError(
        'Maintenance record could not be cancelled because its status changed concurrently.',
        409,
        'MAINTENANCE_NOT_CANCELLABLE'
      );
    }

    return cancelledScheduled;
  }

  // In Progress cancellation requires explicit safe-to-return confirmation
  if (confirmSafeToReturn !== true) {
    throw new AppError(
      'Cannot cancel an active In Progress maintenance order without explicit confirmation (confirmSafeToReturn: true) that the vehicle is safe to return to service.',
      409,
      'SAFE_RETURN_CONFIRMATION_REQUIRED'
    );
  }

  const session = await mongoose.startSession();

  try {
    session.startTransaction();

    const maintenance = await MaintenanceLog.findById(id).session(session).lean();
    if (!maintenance) {
      throw new AppError('Maintenance record not found.', 404, 'MAINTENANCE_NOT_FOUND');
    }

    if (maintenance.status !== 'In Progress') {
      throw new AppError(
        `Cannot cancel maintenance while status is "${maintenance.status}".`,
        409,
        'MAINTENANCE_NOT_CANCELLABLE'
      );
    }

    await verifySafeVehicleReleaseFromShop({
      vehicleId: maintenance.vehicle,
      excludeMaintenanceId: id,
      session
    });

    const cancellationTimestamp = new Date();
    const cancelledActive = await MaintenanceLog.findOneAndUpdate(
      { _id: id, status: 'In Progress' },
      {
        $set: {
          status: 'Cancelled',
          cancellationReason,
          cancelledAt: cancellationTimestamp,
          ...(cost !== undefined ? { cost } : {})
        }
      },
      { new: true, runValidators: true, session }
    )
      .populate('vehicle', VEHICLE_POPULATE_SELECT)
      .lean();

    if (!cancelledActive) {
      throw new AppError(
        'Maintenance record could not be cancelled because its status changed concurrently.',
        409,
        'MAINTENANCE_NOT_CANCELLABLE'
      );
    }

    const releasedVehicle = await Vehicle.findOneAndUpdate(
      { _id: maintenance.vehicle, status: 'In Shop' },
      { $set: { status: 'Available' } },
      { new: true, runValidators: true, session }
    ).lean();

    if (!releasedVehicle) {
      throw new AppError(
        'Assigned vehicle could not be released from In Shop concurrently.',
        409,
        'VEHICLE_STATE_INCONSISTENT'
      );
    }

    // Only recognize an expense when an explicit positive actual incurred cost was recorded
    const synchronizedExpense =
      cost !== undefined
        ? await synchronizeMaintenanceExpense({
            maintenanceLog: cancelledActive,
            actualCost: cost,
            recognitionDate: cancellationTimestamp,
            session
          })
        : null;

    await session.commitTransaction();
    return {
      ...cancelledActive,
      vehicle: {
        _id: releasedVehicle._id,
        registrationNumber: releasedVehicle.registrationNumber,
        model: releasedVehicle.model,
        type: releasedVehicle.type,
        status: releasedVehicle.status,
        odometer: releasedVehicle.odometer
      },
      synchronizedExpense
    };
  } catch (error) {
    if (session.inTransaction()) {
      await session.abortTransaction();
    }
    handleLifecycleTransactionError(error, 'cancellation');
  } finally {
    await session.endSession();
  }
};
