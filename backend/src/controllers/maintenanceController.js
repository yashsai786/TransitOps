import * as maintenanceService from '../services/maintenanceService.js';
import {
  validateMaintenanceId,
  validateCreateMaintenancePayload,
  validateUpdateMaintenancePayload,
  validateMaintenanceQueryParams
} from '../validators/maintenanceValidator.js';

/**
 * GET /api/maintenance
 * Retrieve maintenance logs with search, filtering, sorting, and pagination.
 */
export const getMaintenanceLogs = async (req, res, next) => {
  try {
    const queryOptions = validateMaintenanceQueryParams(req.query);
    const { maintenanceLogs, pagination } =
      await maintenanceService.getAllMaintenanceLogs(queryOptions);

    res.status(200).json({
      success: true,
      count: maintenanceLogs.length,
      data: {
        maintenanceLogs,
        pagination
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/maintenance/:id
 * Retrieve a single maintenance log by ID with populated vehicle details.
 */
export const getMaintenanceLogById = async (req, res, next) => {
  try {
    const maintenanceId = validateMaintenanceId(req.params.id);
    const maintenanceLog = await maintenanceService.getMaintenanceLogById(maintenanceId);

    res.status(200).json({
      success: true,
      data: {
        maintenanceLog
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/maintenance
 * Create a new Scheduled maintenance record without changing vehicle status.
 */
export const createMaintenanceLog = async (req, res, next) => {
  try {
    const validatedData = validateCreateMaintenancePayload(req.body);
    const maintenanceLog = await maintenanceService.createMaintenanceLog(validatedData);

    res.status(201).json({
      success: true,
      message: 'Scheduled maintenance record created successfully.',
      data: {
        maintenanceLog
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/maintenance/:id
 * Update editable fields on a Scheduled maintenance record.
 */
export const updateMaintenanceLog = async (req, res, next) => {
  try {
    const maintenanceId = validateMaintenanceId(req.params.id);
    const updates = validateUpdateMaintenancePayload(req.body);
    const maintenanceLog = await maintenanceService.updateMaintenanceLog(
      maintenanceId,
      updates
    );

    res.status(200).json({
      success: true,
      message: 'Maintenance record updated successfully.',
      data: {
        maintenanceLog
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/maintenance/:id
 * Delete an unused Scheduled maintenance record.
 */
export const deleteMaintenanceLog = async (req, res, next) => {
  try {
    const maintenanceId = validateMaintenanceId(req.params.id);
    const deletedLog = await maintenanceService.deleteMaintenanceLog(maintenanceId);

    res.status(200).json({
      success: true,
      message: 'Maintenance record deleted successfully.',
      data: {
        maintenanceLog: deletedLog
      }
    });
  } catch (error) {
    next(error);
  }
};
