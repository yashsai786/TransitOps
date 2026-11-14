import * as geocodingService from '../services/geocodingService.js';
import * as routingService from '../services/routingService.js';
import {
  validateGeocodeQueryParams,
  validateCalculateRoutePayload
} from '../validators/routingValidator.js';

/**
 * GET /api/routing/geocode?q=<location>&limit=<1-10>
 * Convert a user-entered location string into normalized geographical coordinates.
 */
export const geocodeLocation = async (req, res, next) => {
  try {
    const { query, limit } = validateGeocodeQueryParams(req.query);
    const result = await geocodingService.searchLocations({ query, limit });

    res.status(200).json({
      success: true,
      count: result.locations.length,
      message:
        result.locations.length === 0
          ? 'No matching locations found.'
          : 'Locations retrieved successfully.',
      data: {
        locations: result.locations,
        provider: result.provider,
        attribution: result.attribution,
        cached: result.cached
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/routing/calculate
 * Calculate road route distance (km), estimated duration, and GeoJSON geometry via OSRM.
 */
export const calculateRoute = async (req, res, next) => {
  try {
    const coordinates = validateCalculateRoutePayload(req.body);
    const route = await routingService.calculateRoute(coordinates);

    res.status(200).json({
      success: true,
      message: 'Road route calculated successfully.',
      data: {
        distanceKm: route.distanceKm,
        durationSeconds: route.durationSeconds,
        durationMinutes: route.durationMinutes,
        geometry: route.geometry,
        sourceCoordinates: route.sourceCoordinates,
        destinationCoordinates: route.destinationCoordinates,
        alternatives: route.alternatives,
        provider: route.provider,
        calculatedAt: route.calculatedAt,
        cached: route.cached,
        limitations: route.limitations
      }
    });
  } catch (error) {
    next(error);
  }
};
