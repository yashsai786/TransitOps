import Expense from '../models/Expense.js';
import Vehicle from '../models/Vehicle.js';
import Trip from '../models/Trip.js';
import { AppError } from '../utils/AppError.js';

const VEHICLE_POPULATE_SELECT = 'registrationNumber model type';
const TRIP_POPULATE_SELECT = 'source destination status';

const handlePersistenceError = (error) => {
  if (error?.name === 'ValidationError') {
    const firstMessage =
      Object.values(error.errors || {})[0]?.message || 'Invalid expense data.';
    throw new AppError(firstMessage, 400, 'VALIDATION_ERROR');
  }

  if (error?.name === 'CastError') {
    throw new AppError(
      'Invalid expense, vehicle, or trip identifier format.',
      400,
      'VALIDATION_ERROR'
    );
  }

  throw error;
};

const validateExpenseReferences = async ({ vehicleId, tripId }) => {
  const vehicle = await Vehicle.findById(vehicleId)
    .select('registrationNumber model type')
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
 * Retrieve expenses with search, filtering, sorting, database-level pagination,
 * and populated vehicle and optional trip details.
 */
export const getAllExpenses = async (queryOptions = {}) => {
  const {
    search,
    category,
    sourceType,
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

  if (category) {
    filter.category = category;
  }

  if (sourceType) {
    filter.sourceType = sourceType;
  }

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
      $or: [{ registrationNumber: searchRegex }, { model: searchRegex }]
    })
      .select('_id')
      .lean();

    const matchingVehicleIds = matchingVehicles.map((v) => v._id);
    filter.$or = [{ description: searchRegex }];
    if (matchingVehicleIds.length > 0) {
      filter.$or.push({ vehicle: { $in: matchingVehicleIds } });
    }
  }

  const direction = sortOrder === 'asc' ? 1 : -1;
  const sort = { [sortBy]: direction, _id: direction };
  const skip = (page - 1) * limit;

  const [expenses, totalRecords] = await Promise.all([
    Expense.find(filter)
      .populate('vehicle', VEHICLE_POPULATE_SELECT)
      .populate('trip', TRIP_POPULATE_SELECT)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Expense.countDocuments(filter)
  ]);

  const totalPages = totalRecords === 0 ? 0 : Math.ceil(totalRecords / limit);

  return {
    expenses,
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
 * Retrieve a single expense record by ObjectId.
 */
export const getExpenseById = async (id) => {
  const expense = await Expense.findById(id)
    .populate('vehicle', VEHICLE_POPULATE_SELECT)
    .populate('trip', TRIP_POPULATE_SELECT)
    .lean();

  if (!expense) {
    throw new AppError('Expense record not found.', 404, 'EXPENSE_NOT_FOUND');
  }

  return expense;
};

/**
 * Create a new manually entered operational Expense with system-managed sourceType: 'Manual'.
 */
export const createExpense = async (data) => {
  await validateExpenseReferences({
    vehicleId: data.vehicle,
    tripId: data.trip
  });

  try {
    const created = await Expense.create({
      vehicle: data.vehicle,
      trip: data.trip || null,
      category: data.category,
      amount: data.amount,
      description: data.description,
      date: data.date,
      sourceType: 'Manual',
      sourceId: null
    });

    return await getExpenseById(String(created._id));
  } catch (error) {
    handlePersistenceError(error);
  }
};

/**
 * Update an eligible manually created Expense.
 * Prohibits editing system-generated Maintenance expenses or ambiguous legacy Fuel/Maintenance records.
 */
export const updateExpense = async (id, updates) => {
  const existing = await Expense.findById(id).lean();
  if (!existing) {
    throw new AppError('Expense record not found.', 404, 'EXPENSE_NOT_FOUND');
  }

  if (existing.sourceType === 'Maintenance' || existing.sourceId) {
    throw new AppError(
      'System-generated maintenance expenses cannot be edited directly. Update costs via the Maintenance module.',
      409,
      'SYSTEM_EXPENSE_NOT_EDITABLE'
    );
  }

  if (
    !existing.sourceType &&
    (existing.category === 'Fuel' || existing.category === 'Maintenance')
  ) {
    throw new AppError(
      `Legacy "${existing.category}" expense has ambiguous source ownership and requires reconciliation before modification.`,
      409,
      'LEGACY_OWNERSHIP_AMBIGUOUS'
    );
  }

  const targetVehicleId = updates.vehicle || String(existing.vehicle);
  const targetTripId =
    updates.trip !== undefined
      ? updates.trip
      : existing.trip
        ? String(existing.trip)
        : null;

  await validateExpenseReferences({
    vehicleId: targetVehicleId,
    tripId: targetTripId
  });

  try {
    const updated = await Expense.findOneAndUpdate(
      { _id: id, sourceType: { $ne: 'Maintenance' } },
      { $set: updates },
      { new: true, runValidators: true }
    )
      .populate('vehicle', VEHICLE_POPULATE_SELECT)
      .populate('trip', TRIP_POPULATE_SELECT)
      .lean();

    if (!updated) {
      throw new AppError(
        'Expense could not be updated because its source state changed concurrently.',
        409,
        'SYSTEM_EXPENSE_NOT_EDITABLE'
      );
    }

    return updated;
  } catch (error) {
    handlePersistenceError(error);
  }
};

/**
 * Delete an eligible manually created Expense without cascade-deleting related records.
 * Prohibits deleting system-generated Maintenance expenses with 409 Conflict.
 */
export const deleteExpense = async (id) => {
  const existing = await Expense.findById(id).lean();
  if (!existing) {
    throw new AppError('Expense record not found.', 404, 'EXPENSE_NOT_FOUND');
  }

  if (existing.sourceType === 'Maintenance' || existing.sourceId) {
    throw new AppError(
      'System-generated maintenance expenses cannot be deleted directly.',
      409,
      'SYSTEM_EXPENSE_NOT_DELETABLE'
    );
  }

  const deleted = await Expense.findOneAndDelete({
    _id: id,
    sourceType: { $ne: 'Maintenance' }
  })
    .populate('vehicle', VEHICLE_POPULATE_SELECT)
    .populate('trip', TRIP_POPULATE_SELECT)
    .lean();

  if (!deleted) {
    throw new AppError(
      'Expense could not be deleted because its source state changed concurrently.',
      409,
      'SYSTEM_EXPENSE_NOT_DELETABLE'
    );
  }

  return deleted;
};
