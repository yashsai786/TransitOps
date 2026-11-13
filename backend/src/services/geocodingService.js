import { AppError } from '../utils/AppError.js';

const DEFAULT_BASE_URL = 'https://nominatim.openstreetmap.org';
const DEFAULT_USER_AGENT = 'TransitOps-FleetPlatform/1.0';
const DEFAULT_TIMEOUT_MS = 8000;
const DEFAULT_MIN_INTERVAL_MS = 1100;
const DEFAULT_CACHE_TTL_MS = 300000;
const MAX_CACHE_ENTRIES = 200;

const geocodeCache = new Map();
let lastProviderRequestAt = 0;
let throttleChain = Promise.resolve();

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
 * Resolve geocoding provider configuration from environment variables.
 * Never accepts upstream URLs from client requests (SSRF prevention).
 */
export const getGeocodingConfig = () => {
  const rawBaseUrl = process.env.GEOCODING_BASE_URL?.trim() || DEFAULT_BASE_URL;
  let parsedBase;

  try {
    parsedBase = new URL(rawBaseUrl);
  } catch {
    throw new AppError(
      'Geocoding provider configuration is invalid.',
      500,
      'GEOCODING_CONFIG_ERROR'
    );
  }

  if (parsedBase.protocol !== 'http:' && parsedBase.protocol !== 'https:') {
    throw new AppError(
      'Geocoding provider protocol must be HTTP or HTTPS.',
      500,
      'GEOCODING_CONFIG_ERROR'
    );
  }

  const normalizedBase = parsedBase.toString().replace(/\/+$/, '');
  const searchUrl = normalizedBase.endsWith('/search')
    ? normalizedBase
    : `${normalizedBase}/search`;

  return {
    searchUrl,
    userAgent: process.env.GEOCODING_USER_AGENT?.trim() || DEFAULT_USER_AGENT,
    timeoutMs: parsePositiveIntEnv(process.env.GEOCODING_TIMEOUT_MS, DEFAULT_TIMEOUT_MS, 1000, 30000),
    minIntervalMs: parsePositiveIntEnv(
      process.env.GEOCODING_MIN_INTERVAL_MS,
      DEFAULT_MIN_INTERVAL_MS,
      200,
      10000
    ),
    cacheTtlMs: parsePositiveIntEnv(
      process.env.GEOCODING_CACHE_TTL_MS,
      DEFAULT_CACHE_TTL_MS,
      10000,
      3600000
    )
  };
};

/**
 * Coordinate outbound requests across callers within this process so public Nominatim's
 * 1 request/second usage policy is respected. Multi-instance deployments should back this
 * with a shared distributed cache/rate limiter or self-hosted Nominatim instance.
 */
const scheduleThrottledRequest = (minIntervalMs, task) => {
  const run = throttleChain.then(async () => {
    const elapsed = Date.now() - lastProviderRequestAt;
    if (elapsed < minIntervalMs) {
      await new Promise((resolve) => setTimeout(resolve, minIntervalMs - elapsed));
    }
    lastProviderRequestAt = Date.now();
    return task();
  });

  throttleChain = run.catch(() => {});
  return run;
};

const readFromCache = (cacheKey) => {
  const entry = geocodeCache.get(cacheKey);
  if (!entry) {
    return null;
  }
  if (Date.now() > entry.expiresAt) {
    geocodeCache.delete(cacheKey);
    return null;
  }
  return entry.locations;
};

const writeToCache = (cacheKey, locations, ttlMs) => {
  if (geocodeCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = geocodeCache.keys().next().value;
    if (oldestKey !== undefined) {
      geocodeCache.delete(oldestKey);
    }
  }
  geocodeCache.set(cacheKey, {
    locations,
    expiresAt: Date.now() + ttlMs
  });
};

/**
 * Normalize a single Nominatim-compatible search item and validate coordinate bounds.
 * Returns null if required fields or coordinate ranges are invalid.
 */
export const normalizeGeocodingResult = (item) => {
  if (!item || typeof item !== 'object') {
    return null;
  }

  const displayName =
    typeof item.display_name === 'string' ? item.display_name.trim() : '';
  const latitude = Number(item.lat);
  const longitude = Number(item.lon);

  if (
    !displayName ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null;
  }

  const address = item.address && typeof item.address === 'object' ? item.address : {};
  const city =
    address.city ||
    address.town ||
    address.village ||
    address.municipality ||
    address.county ||
    null;

  return {
    displayName,
    latitude,
    longitude,
    city: typeof city === 'string' && city.trim() ? city.trim() : null,
    state: typeof address.state === 'string' && address.state.trim() ? address.state.trim() : null,
    country:
      typeof address.country === 'string' && address.country.trim()
        ? address.country.trim()
        : null,
    providerPlaceId:
      item.place_id !== undefined && item.place_id !== null ? String(item.place_id) : null
  };
};

/**
 * Search for geographical coordinates matching an explicit user-triggered location query.
 * @param {{ query: string, limit?: number }} params
 * @returns {Promise<{ locations: Array, provider: string, attribution: string, cached: boolean }>}
 */
export const searchLocations = async ({ query, limit = 5 }) => {
  const config = getGeocodingConfig();
  const cacheKey = `${query.toLowerCase()}::${limit}`;

  const cachedLocations = readFromCache(cacheKey);
  if (cachedLocations !== null) {
    return {
      locations: cachedLocations,
      provider: 'nominatim',
      attribution: '© OpenStreetMap contributors',
      cached: true
    };
  }

  const url = new URL(config.searchUrl);
  url.searchParams.set('q', query);
  url.searchParams.set('format', 'json');
  url.searchParams.set('limit', String(limit));
  url.searchParams.set('addressdetails', '1');

  const rawPayload = await scheduleThrottledRequest(config.minIntervalMs, async () => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), config.timeoutMs);

    try {
      const response = await fetch(url.toString(), {
        method: 'GET',
        headers: {
          'Accept': 'application/json',
          'User-Agent': config.userAgent
        },
        signal: controller.signal
      });

      if (response.status === 429) {
        throw new AppError(
          'Location geocoding provider rate limit exceeded. Please try again shortly.',
          429,
          'GEOCODING_RATE_LIMITED'
        );
      }

      if (!response.ok) {
        throw new AppError(
          'Location geocoding provider is currently unavailable.',
          503,
          'GEOCODING_UNAVAILABLE'
        );
      }

      let data;
      try {
        data = await response.json();
      } catch {
        throw new AppError(
          'Received an invalid response from the geocoding provider.',
          502,
          'GEOCODING_INVALID_RESPONSE'
        );
      }

      if (!Array.isArray(data)) {
        throw new AppError(
          'Received an unexpected response format from the geocoding provider.',
          502,
          'GEOCODING_INVALID_RESPONSE'
        );
      }

      return data;
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }

      if (error?.name === 'AbortError' || error?.name === 'TimeoutError') {
        throw new AppError(
          'Location geocoding request timed out. Please try again.',
          504,
          'GEOCODING_TIMEOUT'
        );
      }

      throw new AppError(
        'Unable to reach the location geocoding provider.',
        503,
        'GEOCODING_UNAVAILABLE'
      );
    } finally {
      clearTimeout(timeoutId);
    }
  });

  const locations = rawPayload
    .map(normalizeGeocodingResult)
    .filter((item) => item !== null)
    .slice(0, limit);

  writeToCache(cacheKey, locations, config.cacheTtlMs);

  return {
    locations,
    provider: 'nominatim',
    attribution: '© OpenStreetMap contributors',
    cached: false
  };
};
