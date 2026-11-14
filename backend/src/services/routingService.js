import { AppError } from '../utils/AppError.js';

const DEFAULT_OSRM_BASE_URL = 'https://router.project-osrm.org';
const DEFAULT_USER_AGENT = 'TransitOps-FleetPlatform/1.0';
const DEFAULT_TIMEOUT_MS = 8000;
const DEFAULT_CACHE_TTL_MS = 300000;
const MAX_CACHE_ENTRIES = 200;
const IDENTICAL_COORDINATE_EPSILON = 1e-6;

export const ROUTE_LIMITATIONS = Object.freeze([
  'Estimated driving route calculated using standard OSRM road profile.',
  'Not verified for heavy truck restrictions, height, width, axle weight, hazmat, or commercial permits.',
  'Does not include live traffic conditions or guaranteed arrival times.'
]);

const routeCache = new Map();

const parsePositiveIntEnv = (rawValue, fallback, min, max) => {
  if (rawValue === undefined || !/^\d+$/.test(String(rawValue).trim())) {
    return fallback;
  }
  const parsed = Number.parseInt(String(rawValue).trim(), 10);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    return fallback;
  }
  return parsed;
};

/**
 * Resolve OSRM routing provider configuration from environment variables.
 * Never accepts upstream URLs from client requests (SSRF prevention).
 */
export const getRoutingConfig = () => {
  const rawBaseUrl = process.env.OSRM_BASE_URL?.trim() || DEFAULT_OSRM_BASE_URL;
  let parsedBase;

  try {
    parsedBase = new URL(rawBaseUrl);
  } catch {
    throw new AppError(
      'Routing provider configuration is invalid.',
      500,
      'ROUTING_CONFIG_ERROR'
    );
  }

  if (parsedBase.protocol !== 'http:' && parsedBase.protocol !== 'https:') {
    throw new AppError(
      'Routing provider protocol must be HTTP or HTTPS.',
      500,
      'ROUTING_CONFIG_ERROR'
    );
  }

  return {
    baseUrl: parsedBase.toString().replace(/\/+$/, ''),
    userAgent: process.env.OSRM_USER_AGENT?.trim() || DEFAULT_USER_AGENT,
    timeoutMs: parsePositiveIntEnv(process.env.OSRM_TIMEOUT_MS, DEFAULT_TIMEOUT_MS, 1000, 30000),
    cacheTtlMs: parsePositiveIntEnv(
      process.env.OSRM_CACHE_TTL_MS,
      DEFAULT_CACHE_TTL_MS,
      10000,
      3600000
    )
  };
};

const isValidLatitude = (value) =>
  typeof value === 'number' && Number.isFinite(value) && value >= -90 && value <= 90;

const isValidLongitude = (value) =>
  typeof value === 'number' && Number.isFinite(value) && value >= -180 && value <= 180;

/**
 * Validate source and destination WGS84 coordinates and reject identical pairs.
 * @param {{ sourceLatitude: number, sourceLongitude: number, destinationLatitude: number, destinationLongitude: number }} coords
 */
export const validateRouteCoordinates = ({
  sourceLatitude,
  sourceLongitude,
  destinationLatitude,
  destinationLongitude
}) => {
  if (!isValidLatitude(sourceLatitude) || !isValidLongitude(sourceLongitude)) {
    throw new AppError(
      'Source coordinates must have latitude in [-90, 90] and longitude in [-180, 180].',
      400,
      'INVALID_COORDINATES'
    );
  }

  if (!isValidLatitude(destinationLatitude) || !isValidLongitude(destinationLongitude)) {
    throw new AppError(
      'Destination coordinates must have latitude in [-90, 90] and longitude in [-180, 180].',
      400,
      'INVALID_COORDINATES'
    );
  }

  if (
    Math.abs(sourceLatitude - destinationLatitude) < IDENTICAL_COORDINATE_EPSILON &&
    Math.abs(sourceLongitude - destinationLongitude) < IDENTICAL_COORDINATE_EPSILON
  ) {
    throw new AppError(
      'Source and destination coordinates cannot be identical.',
      400,
      'IDENTICAL_COORDINATES'
    );
  }

  return {
    sourceLatitude,
    sourceLongitude,
    destinationLatitude,
    destinationLongitude
  };
};

/**
 * Convert OSRM distance from metres to kilometres (2 decimal places).
 * @param {number} meters
 * @returns {number}
 */
export const convertMetersToKilometers = (meters) => {
  if (typeof meters !== 'number' || !Number.isFinite(meters) || meters < 0) {
    throw new AppError(
      'Routing provider returned an invalid route distance.',
      502,
      'ROUTING_INVALID_RESPONSE'
    );
  }
  return Number((meters / 1000).toFixed(2));
};

/**
 * Convert OSRM duration from seconds to whole seconds and rounded minutes.
 * @param {number} seconds
 * @returns {{ durationSeconds: number, durationMinutes: number }}
 */
export const convertSecondsToDuration = (seconds) => {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) {
    throw new AppError(
      'Routing provider returned an invalid route duration.',
      502,
      'ROUTING_INVALID_RESPONSE'
    );
  }

  const durationSeconds = Math.round(seconds);
  const durationMinutes = durationSeconds === 0 ? 0 : Math.max(1, Math.round(durationSeconds / 60));

  return {
    durationSeconds,
    durationMinutes
  };
};

/**
 * Validate and extract GeoJSON LineString geometry from an OSRM route object.
 * @param {Object} geometry
 * @returns {{ type: 'LineString', coordinates: number[][] }}
 */
export const extractRouteGeometry = (geometry) => {
  if (
    !geometry ||
    typeof geometry !== 'object' ||
    geometry.type !== 'LineString' ||
    !Array.isArray(geometry.coordinates) ||
    geometry.coordinates.length < 2
  ) {
    throw new AppError(
      'Routing provider returned an invalid or incomplete route geometry.',
      502,
      'ROUTING_INVALID_RESPONSE'
    );
  }

  const normalizedCoordinates = geometry.coordinates.map((pair) => {
    if (
      !Array.isArray(pair) ||
      pair.length < 2 ||
      !isValidLongitude(pair[0]) ||
      !isValidLatitude(pair[1])
    ) {
      throw new AppError(
        'Routing provider returned invalid coordinates in route geometry.',
        502,
        'ROUTING_INVALID_RESPONSE'
      );
    }
    return [pair[0], pair[1]];
  });

  return {
    type: 'LineString',
    coordinates: normalizedCoordinates
  };
};

const normalizeOsrmRoute = (route) => {
  if (!route || typeof route !== 'object') {
    throw new AppError(
      'Routing provider returned an invalid route entry.',
      502,
      'ROUTING_INVALID_RESPONSE'
    );
  }

  const distanceKm = convertMetersToKilometers(route.distance);
  const { durationSeconds, durationMinutes } = convertSecondsToDuration(route.duration);
  const geometry = extractRouteGeometry(route.geometry);

  return {
    distanceKm,
    durationSeconds,
    durationMinutes,
    geometry
  };
};

const buildCacheKey = ({
  sourceLatitude,
  sourceLongitude,
  destinationLatitude,
  destinationLongitude
}) => {
  return [
    sourceLongitude.toFixed(6),
    sourceLatitude.toFixed(6),
    destinationLongitude.toFixed(6),
    destinationLatitude.toFixed(6)
  ].join(':');
};

const readFromCache = (cacheKey) => {
  const entry = routeCache.get(cacheKey);
  if (!entry) {
    return null;
  }
  if (Date.now() > entry.expiresAt) {
    routeCache.delete(cacheKey);
    return null;
  }
  return entry.route;
};

const writeToCache = (cacheKey, route, ttlMs) => {
  if (routeCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = routeCache.keys().next().value;
    if (oldestKey !== undefined) {
      routeCache.delete(oldestKey);
    }
  }
  routeCache.set(cacheKey, {
    route,
    expiresAt: Date.now() + ttlMs
  });
};

const fetchOsrmRoutePayload = async (config, coords) => {
  // OSRM requires explicit {longitude},{latitude} ordering
  const path = `/route/v1/driving/${coords.sourceLongitude},${coords.sourceLatitude};${coords.destinationLongitude},${coords.destinationLatitude}`;
  const url = new URL(`${config.baseUrl}${path}`);
  url.searchParams.set('overview', 'full');
  url.searchParams.set('geometries', 'geojson');
  url.searchParams.set('alternatives', 'true');
  url.searchParams.set('steps', 'false');

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), config.timeoutMs);

  try {
    const response = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': config.userAgent
      },
      signal: controller.signal
    });

    if (response.status === 429) {
      throw new AppError(
        'Routing provider rate limit exceeded. Please try again shortly.',
        429,
        'ROUTING_RATE_LIMITED'
      );
    }

    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok) {
      if (response.status === 400 && payload?.code === 'NoRoute') {
        throw new AppError(
          'No drivable road route could be found between the selected locations.',
          422,
          'NO_ROUTE_FOUND'
        );
      }

      if (response.status === 400) {
        throw new AppError(
          payload?.message || 'Routing provider rejected the supplied coordinates.',
          400,
          'INVALID_COORDINATES'
        );
      }

      throw new AppError(
        'Road routing provider is currently unavailable.',
        503,
        'ROUTING_UNAVAILABLE'
      );
    }

    if (!payload || typeof payload !== 'object' || typeof payload.code !== 'string') {
      throw new AppError(
        'Received an invalid response from the routing provider.',
        502,
        'ROUTING_INVALID_RESPONSE'
      );
    }

    if (payload.code === 'NoRoute' || payload.code === 'NoSegment') {
      throw new AppError(
        'No drivable road route could be found between the selected locations.',
        422,
        'NO_ROUTE_FOUND'
      );
    }

    if (payload.code === 'InvalidQuery' || payload.code === 'InvalidValue') {
      throw new AppError(
        payload.message || 'Routing provider rejected the supplied coordinates.',
        400,
        'INVALID_COORDINATES'
      );
    }

    if (payload.code !== 'Ok' || !Array.isArray(payload.routes) || payload.routes.length === 0) {
      throw new AppError(
        'No drivable road route was returned by the routing provider.',
        422,
        'NO_ROUTE_FOUND'
      );
    }

    return payload;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    if (error?.name === 'AbortError' || error?.name === 'TimeoutError') {
      throw new AppError(
        'Road routing request timed out. Please try again.',
        504,
        'ROUTING_TIMEOUT'
      );
    }

    throw new AppError(
      'Unable to reach the road routing provider.',
      503,
      'ROUTING_UNAVAILABLE'
    );
  } finally {
    clearTimeout(timeoutId);
  }
};

/**
 * Calculate drivable road route distance, duration, and GeoJSON geometry via OSRM.
 * Uses bounded server-side caching to verify route metadata and avoid duplicate provider calls.
 */
export const calculateRoute = async (rawCoords) => {
  const coords = validateRouteCoordinates(rawCoords);
  const config = getRoutingConfig();
  const cacheKey = buildCacheKey(coords);

  const cachedRoute = readFromCache(cacheKey);
  if (cachedRoute) {
    return {
      ...cachedRoute,
      cached: true
    };
  }

  const payload = await fetchOsrmRoutePayload(config, coords);
  const normalizedRoutes = payload.routes.map(normalizeOsrmRoute);
  const [primaryRoute, ...alternativeRoutes] = normalizedRoutes;

  const result = {
    distanceKm: primaryRoute.distanceKm,
    durationSeconds: primaryRoute.durationSeconds,
    durationMinutes: primaryRoute.durationMinutes,
    geometry: primaryRoute.geometry,
    sourceCoordinates: {
      type: 'Point',
      coordinates: [coords.sourceLongitude, coords.sourceLatitude]
    },
    destinationCoordinates: {
      type: 'Point',
      coordinates: [coords.destinationLongitude, coords.destinationLatitude]
    },
    alternatives: alternativeRoutes,
    provider: 'osrm',
    calculatedAt: new Date(),
    limitations: ROUTE_LIMITATIONS
  };

  writeToCache(cacheKey, result, config.cacheTtlMs);

  return {
    ...result,
    cached: false
  };
};
