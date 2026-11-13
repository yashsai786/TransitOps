import * as geocodingService from '../services/geocodingService.js';
import { validateGeocodeQueryParams } from '../validators/routingValidator.js';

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
