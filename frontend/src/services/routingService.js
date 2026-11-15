import apiClient from './api.js';

/**
 * Search for geographical coordinates matching an explicit user-triggered location query
 * via GET /api/routing/geocode (backed by Nominatim with server-side caching & throttling).
 * @param {string} query
 * @param {{ limit?: number, signal?: AbortSignal }} [options]
 * @returns {Promise<{ locations: Array, provider: string, attribution: string, cached: boolean, count: number, message: string }>}
 */
export const searchLocations = async (query, options = {}) => {
  const { limit = 5, signal } = options;
  const trimmedQuery = typeof query === 'string' ? query.trim() : '';

  const response = await apiClient.get('/routing/geocode', {
    params: {
      q: trimmedQuery,
      limit
    },
    signal
  });

  const payload = response.data?.data || {};
  return {
    locations: Array.isArray(payload.locations) ? payload.locations : [],
    provider: payload.provider || 'nominatim',
    attribution: payload.attribution || '© OpenStreetMap contributors',
    cached: Boolean(payload.cached),
    count: response.data?.count ?? 0,
    message: response.data?.message || ''
  };
};

/**
 * Calculate road route distance (km), estimated duration, and GeoJSON geometry
 * via POST /api/routing/calculate (backed by OSRM with server-side caching).
 * @param {{ latitude: number, longitude: number }} source
 * @param {{ latitude: number, longitude: number }} destination
 * @param {{ signal?: AbortSignal }} [options]
 */
export const calculateRoute = async (source, destination, options = {}) => {
  const { signal } = options;

  const response = await apiClient.post(
    '/routing/calculate',
    {
      sourceLatitude: Number(source?.latitude),
      sourceLongitude: Number(source?.longitude),
      destinationLatitude: Number(destination?.latitude),
      destinationLongitude: Number(destination?.longitude)
    },
    { signal }
  );

  return response.data?.data || null;
};

/**
 * Format duration in minutes into a human-readable string (e.g. "3 hr 25 min").
 * @param {number | null | undefined} durationMinutes
 * @returns {string}
 */
export const formatDurationMinutes = (durationMinutes) => {
  if (typeof durationMinutes !== 'number' || !Number.isFinite(durationMinutes) || durationMinutes < 0) {
    return '—';
  }

  const rounded = Math.round(durationMinutes);
  if (rounded === 0) {
    return '0 min';
  }

  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;

  if (hours === 0) {
    return `${mins} min`;
  }
  if (mins === 0) {
    return `${hours} hr`;
  }
  return `${hours} hr ${mins} min`;
};
