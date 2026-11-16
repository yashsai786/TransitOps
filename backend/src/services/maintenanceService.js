import MaintenanceLog from '../models/MaintenanceLog.js';
import Vehicle from '../models/Vehicle.js';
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
