import * as tripService from '../services/tripService.js';
import { PERMISSIONS } from '../config/roles.js';
import { getUserPermissions } from '../middleware/rbacMiddleware.js';
import { AppError } from '../utils/AppError.js';
import {
  validateTripId,
  validateCreateTripPayload,
  validateUpdateTripPayload,
  validateCompleteTripPayload,
  validateCancelTripPayload,
  validateTripQueryParams,
  validateEligibleVehiclesQueryParams,
  validateEligibleDriversQueryParams
} from '../validators/tripValidator.js';

const hasPermissionAny = (user, perms) => {
  const userPerms = getUserPermissions(user);
  return perms.some((p) => userPerms.includes(p));
};

const canReadRevenue = (user) =>
  hasPermissionAny(user, [
    PERMISSIONS.FINANCE_READ,
    PERMISSIONS.EXPENSES_READ,
    PERMISSIONS.REPORTS_READ
  ]);

const canWriteRevenue = (user) =>
  hasPermissionAny(user, [PERMISSIONS.FINANCE_READ, PERMISSIONS.EXPENSES_MANAGE]);

const sanitizeTripRevenueForCaller = (trip, user) => {
  if (!trip || canReadRevenue(user)) {
    return trip;
  }
  const { actualRevenue: _omitted, ...rest } = trip;
  return rest;
};

/**
 * GET /api/trips/eligible-vehicles
 * Retrieve vehicles eligible for trip assignment with optional filtering and pagination.
 */
export const getEligibleVehicles = async (req, res, next) => {
  try {
    const queryOptions = validateEligibleVehiclesQueryParams(req.query);
    const { vehicles, pagination } = await tripService.getEligibleVehicles(queryOptions);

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
 * GET /api/trips/eligible-drivers
 * Retrieve drivers eligible for trip assignment with optional filtering and pagination.
 */
export const getEligibleDrivers = async (req, res, next) => {
  try {
    const queryOptions = validateEligibleDriversQueryParams(req.query);
    const { drivers, pagination } = await tripService.getEligibleDrivers(queryOptions);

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
 * GET /api/trips
 * Retrieve trips with search, filtering, sorting, pagination, and populated references.
 */
export const getTrips = async (req, res, next) => {
  try {
    const queryOptions = validateTripQueryParams(req.query);
    const { trips, pagination } = await tripService.getAllTrips(queryOptions);

    res.status(200).json({
      success: true,
      count: trips.length,
      data: {
        trips: trips.map((t) => sanitizeTripRevenueForCaller(t, req.user)),
        pagination
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/trips/:id
 * Retrieve a single trip by ID with populated vehicle and driver details.
 */
export const getTripById = async (req, res, next) => {
  try {
    const tripId = validateTripId(req.params.id);
    const trip = await tripService.getTripById(tripId);

    res.status(200).json({
      success: true,
      data: {
        trip: sanitizeTripRevenueForCaller(trip, req.user)
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/trips
 * Create a new Draft trip.
 */
export const createTrip = async (req, res, next) => {
  try {
    const validatedData = validateCreateTripPayload(req.body);
    const trip = await tripService.createTrip(validatedData);

    res.status(201).json({
      success: true,
      message: 'Draft trip created successfully.',
      data: {
        trip
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/trips/:id
 * Update editable fields of a Draft trip.
 */
export const updateTrip = async (req, res, next) => {
  try {
    const tripId = validateTripId(req.params.id);
    const updates = validateUpdateTripPayload(req.body);
    const trip = await tripService.updateTrip(tripId, updates);

    res.status(200).json({
      success: true,
      message: 'Trip updated successfully.',
      data: {
        trip
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/trips/:id/dispatch
 * Atomically validate and dispatch a Draft trip, acquiring the vehicle and driver.
 */
export const dispatchTrip = async (req, res, next) => {
  try {
    const tripId = validateTripId(req.params.id);
    const trip = await tripService.dispatchTrip(tripId);

    res.status(200).json({
      success: true,
      message: 'Trip dispatched successfully.',
      data: {
        trip
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/trips/:id/complete
 * Atomically complete a Dispatched trip, update vehicle odometer, and release resources.
 */
export const completeTrip = async (req, res, next) => {
  try {
    const tripId = validateTripId(req.params.id);
    const completionData = validateCompleteTripPayload(req.body);

    if (completionData.actualRevenue !== undefined && !canWriteRevenue(req.user)) {
      throw new AppError(
        'You are not authorized to record or modify trip revenue.',
        403,
        'FORBIDDEN'
      );
    }

    const trip = await tripService.completeTrip(tripId, completionData);

    res.status(200).json({
      success: true,
      message: 'Trip completed successfully.',
      data: {
        trip: sanitizeTripRevenueForCaller(trip, req.user)
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/trips/:id/cancel
 * Cancel a Draft or Dispatched trip while preserving history and safely releasing resources.
 */
export const cancelTrip = async (req, res, next) => {
  try {
    const tripId = validateTripId(req.params.id);
    const cancelData = validateCancelTripPayload(req.body);
    const trip = await tripService.cancelTrip(tripId, cancelData);

    res.status(200).json({
      success: true,
      message: 'Trip cancelled successfully.',
      data: {
        trip
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/trips/:id
 * Permanently delete an unused Draft trip.
 */
export const deleteTrip = async (req, res, next) => {
  try {
    const tripId = validateTripId(req.params.id);
    const deletedTrip = await tripService.deleteTrip(tripId);

    res.status(200).json({
      success: true,
      message: 'Trip deleted successfully.',
      data: {
        trip: deletedTrip
      }
    });
  } catch (error) {
    next(error);
  }
};
