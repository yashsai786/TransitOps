import * as vehicleService from '../services/vehicleService.js';
import {
  validateVehicleId,
  validateCreateVehiclePayload,
  validateUpdateVehiclePayload,
  validateVehicleQueryParams
} from '../validators/vehicleValidator.js';

/**
 * GET /api/vehicles
 * Retrieve registered vehicles with search, filtering, sorting, and pagination.
 */
export const getVehicles = async (req, res, next) => {
  try {
    const queryOptions = validateVehicleQueryParams(req.query);
    const { vehicles, pagination } = await vehicleService.getAllVehicles(queryOptions);

    res.status(200).json({
      success: true,
      count: vehicles.length,
      data: {
        vehicles,
        pagination
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/vehicles/:id
 * Retrieve a single vehicle by ID.
 */
export const getVehicleById = async (req, res, next) => {
  try {
    const vehicleId = validateVehicleId(req.params.id);
    const vehicle = await vehicleService.getVehicleById(vehicleId);

    res.status(200).json({
      success: true,
      data: {
        vehicle
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/vehicles
 * Register a new vehicle.
 */
export const createVehicle = async (req, res, next) => {
  try {
    const validatedData = validateCreateVehiclePayload(req.body);
    const vehicle = await vehicleService.createVehicle(validatedData);

    res.status(201).json({
      success: true,
      message: 'Vehicle registered successfully.',
      data: {
        vehicle
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/vehicles/:id
 * Update editable fields of an existing vehicle.
 */
export const updateVehicle = async (req, res, next) => {
  try {
    const vehicleId = validateVehicleId(req.params.id);
    const updates = validateUpdateVehiclePayload(req.body);
    const vehicle = await vehicleService.updateVehicle(vehicleId, updates);

    res.status(200).json({
      success: true,
      message: 'Vehicle updated successfully.',
      data: {
        vehicle
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/vehicles/:id/retire
 * Safely retire an Available vehicle.
 */
export const retireVehicle = async (req, res, next) => {
  try {
    const vehicleId = validateVehicleId(req.params.id);
    const retiredVehicle = await vehicleService.retireVehicle(vehicleId);

    res.status(200).json({
      success: true,
      message: 'Vehicle retired successfully.',
      data: {
        vehicle: retiredVehicle
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/vehicles/:id
 * Safely delete an unused vehicle record.
 */
export const deleteVehicle = async (req, res, next) => {
  try {
    const vehicleId = validateVehicleId(req.params.id);
    const deletedVehicle = await vehicleService.deleteVehicle(vehicleId);

    res.status(200).json({
      success: true,
      message: 'Vehicle deleted successfully.',
      data: {
        vehicle: deletedVehicle
      }
    });
  } catch (error) {
    next(error);
  }
};
