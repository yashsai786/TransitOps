import * as driverService from '../services/driverService.js';
import { getUserPermissions } from '../middleware/rbacMiddleware.js';
import {
  validateDriverId,
  validateCreateDriverPayload,
  validateUpdateDriverPayload,
  validateUpdateDriverStatusPayload,
  validateDriverQueryParams
} from '../validators/driverValidator.js';

/**
 * GET /api/drivers
 * Retrieve driver records with search, filtering, compliance classification, sorting, and pagination.
 */
export const getDrivers = async (req, res, next) => {
  try {
    const userPermissions = getUserPermissions(req.user);
    const queryOptions = validateDriverQueryParams(req.query);
    const { drivers, pagination } = await driverService.getAllDrivers(
      userPermissions,
      queryOptions
    );

    res.status(200).json({
      success: true,
      count: drivers.length,
      data: {
        drivers,
        pagination
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/drivers/:id
 * Retrieve a single driver by ID with role-appropriate field projection.
 */
export const getDriverById = async (req, res, next) => {
  try {
    const driverId = validateDriverId(req.params.id);
    const userPermissions = getUserPermissions(req.user);
    const driver = await driverService.getDriverById(driverId, userPermissions);

    res.status(200).json({
      success: true,
      data: {
        driver
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/drivers
 * Register a new driver.
 */
export const createDriver = async (req, res, next) => {
  try {
    const validatedData = validateCreateDriverPayload(req.body);
    const driver = await driverService.createDriver(validatedData);

    res.status(201).json({
      success: true,
      message: 'Driver registered successfully.',
      data: {
        driver
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/drivers/:id
 * Update editable driver details.
 */
export const updateDriver = async (req, res, next) => {
  try {
    const driverId = validateDriverId(req.params.id);
    const updates = validateUpdateDriverPayload(req.body);
    const driver = await driverService.updateDriver(driverId, updates);

    res.status(200).json({
      success: true,
      message: 'Driver updated successfully.',
      data: {
        driver
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/drivers/:id/status
 * Execute a controlled driver status transition (Off Duty, Available, Suspended, Reinstatement).
 */
export const updateDriverStatus = async (req, res, next) => {
  try {
    const driverId = validateDriverId(req.params.id);
    const targetStatus = validateUpdateDriverStatusPayload(req.body);
    const driver = await driverService.updateDriverStatus(driverId, targetStatus);

    res.status(200).json({
      success: true,
      message: `Driver status updated to ${driver.status}.`,
      data: {
        driver
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/drivers/:id
 * Safely delete an unused driver record.
 */
export const deleteDriver = async (req, res, next) => {
  try {
    const driverId = validateDriverId(req.params.id);
    const deletedDriver = await driverService.deleteDriver(driverId);

    res.status(200).json({
      success: true,
      message: 'Driver deleted successfully.',
      data: {
        driver: deletedDriver
      }
    });
  } catch (error) {
    next(error);
  }
};
