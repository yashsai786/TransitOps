import * as fuelService from '../services/fuelService.js';
import {
  validateFuelLogId,
  validateIdempotencyKey,
  validateCreateFuelPayload,
  validateUpdateFuelPayload,
  validateFuelQueryParams
} from '../validators/fuelValidator.js';

/**
 * GET /api/fuel
 * Retrieve fuel purchase logs with search, filtering, sorting, and pagination.
 */
export const getFuelLogs = async (req, res, next) => {
  try {
    const queryOptions = validateFuelQueryParams(req.query);
    const { fuelLogs, pagination } = await fuelService.getAllFuelLogs(queryOptions);

    res.status(200).json({
      success: true,
      count: fuelLogs.length,
      data: {
        fuelLogs,
        pagination
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/fuel/:id
 * Retrieve a single fuel purchase log by ID.
 */
export const getFuelLogById = async (req, res, next) => {
  try {
    const fuelLogId = validateFuelLogId(req.params.id);
    const fuelLog = await fuelService.getFuelLogById(fuelLogId);

    res.status(200).json({
      success: true,
      data: {
        fuelLog
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/fuel
 * Record a new fuel purchase log (supports optional Idempotency-Key header).
 */
export const createFuelLog = async (req, res, next) => {
  try {
    const validatedData = validateCreateFuelPayload(req.body);
    const idempotencyKey = validateIdempotencyKey(req.get('Idempotency-Key'));
    const { fuelLog, idempotentReplay } = await fuelService.createFuelLog(validatedData, {
      idempotencyKey
    });

    res.status(idempotentReplay ? 200 : 201).json({
      success: true,
      idempotent: idempotentReplay,
      message: idempotentReplay
        ? 'Duplicate submission ignored; returning existing fuel log.'
        : 'Fuel log recorded successfully.',
      data: {
        fuelLog
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/fuel/:id
 * Update an existing fuel purchase log while validating vehicle-trip relationship.
 */
export const updateFuelLog = async (req, res, next) => {
  try {
    const fuelLogId = validateFuelLogId(req.params.id);
    const updates = validateUpdateFuelPayload(req.body);
    const fuelLog = await fuelService.updateFuelLog(fuelLogId, updates);

    res.status(200).json({
      success: true,
      message: 'Fuel log updated successfully.',
      data: {
        fuelLog
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/fuel/:id
 * Delete an eligible fuel purchase log without affecting vehicles, trips, or expenses.
 */
export const deleteFuelLog = async (req, res, next) => {
  try {
    const fuelLogId = validateFuelLogId(req.params.id);
    const deletedLog = await fuelService.deleteFuelLog(fuelLogId);

    res.status(200).json({
      success: true,
      message: 'Fuel log deleted successfully.',
      data: {
        fuelLog: deletedLog
      }
    });
  } catch (error) {
    next(error);
  }
};
