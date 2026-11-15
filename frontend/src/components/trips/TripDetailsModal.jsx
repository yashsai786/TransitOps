import { useEffect, useState } from 'react';
import {
  X,
  MapPin,
  Truck,
  User,
  Package,
  Route,
  Calendar,
  AlertCircle,
  Loader2,
  Clock
} from 'lucide-react';
import { getTripById } from '../../services/tripService.js';
import { formatDurationMinutes } from '../../services/routingService.js';
import { RouteMap } from '../routing/RouteMap.jsx';
import { StatusBadge } from '../StatusBadge.jsx';

const formatDateTime = (value) => {
  if (!value) {
    return '—';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

const formatDateUtc = (value) => {
  if (!value) {
    return '—';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  });
};

/**
 * Read-only modal presenting persisted MongoDB trip, vehicle, driver, and completion details.
 */
export const TripDetailsModal = ({ isOpen, initialTrip, onClose }) => {
  const [trip, setTrip] = useState(initialTrip || null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    setTrip(initialTrip || null);
    setError(null);

    if (!isOpen || !initialTrip?._id) {
      return undefined;
    }

    const controller = new AbortController();
    setLoading(true);

    getTripById(initialTrip._id, { signal: controller.signal })
      .then((freshTrip) => {
        if (freshTrip) {
          setTrip(freshTrip);
        }
      })
      .catch((err) => {
        if (err?.code === 'ERR_CANCELED' || controller.signal.aborted) {
          return;
        }
        setError(err?.message || 'Unable to refresh trip details from server.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [isOpen, initialTrip]);

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !trip) {
    return null;
  }

  const hasPlannedDistance =
    typeof trip.plannedDistance === 'number' &&
    Number.isFinite(trip.plannedDistance) &&
    trip.plannedDistance > 0;

  const hasEstimatedDuration =
    typeof trip.estimatedDuration === 'number' &&
    Number.isFinite(trip.estimatedDuration) &&
    trip.estimatedDuration > 0;

  const hasSavedGeometry =
    trip.routeGeometry?.type === 'LineString' &&
    Array.isArray(trip.routeGeometry.coordinates) &&
    trip.routeGeometry.coordinates.length >= 2;

  const hasSavedCoordinates = Boolean(
    trip.sourceCoordinates?.coordinates?.length === 2 ||
      trip.destinationCoordinates?.coordinates?.length === 2
  );

  const hasActualDistance =
    typeof trip.actualDistance === 'number' && Number.isFinite(trip.actualDistance);

  const distanceVariance =
    hasPlannedDistance && hasActualDistance
      ? Number((trip.actualDistance - trip.plannedDistance).toFixed(2))
      : null;

  const hasCompletionMetrics =
    trip.status === 'Completed' ||
    (typeof trip.finalOdometer === 'number' && Number.isFinite(trip.finalOdometer)) ||
    (typeof trip.fuelConsumed === 'number' && Number.isFinite(trip.fuelConsumed) && trip.fuelConsumed > 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="trip-details-title"
        className="w-full max-w-2xl rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <h2 id="trip-details-title" className="text-base font-semibold text-white">
                Trip Details
              </h2>
              <StatusBadge status={trip.status} text={trip.status} size="xs" />
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />}
            </div>
            <p className="text-[11px] font-mono text-slate-400">
              Record ID: {trip._id}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close trip details"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 overflow-y-auto text-xs">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200"
            >
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Route Summary & Saved Map */}
          <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <MapPin className="w-3.5 h-3.5 text-sky-400" />
                <span>Route Information</span>
              </div>
              {trip.routingProvider && (
                <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-[10px] font-medium uppercase text-sky-300">
                  {trip.routingProvider}
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <p className="text-slate-500 text-[11px]">Source</p>
                <p className="text-slate-100 font-medium mt-0.5">{trip.source}</p>
              </div>
              <div>
                <p className="text-slate-500 text-[11px]">Destination</p>
                <p className="text-slate-100 font-medium mt-0.5">{trip.destination}</p>
              </div>
            </div>

            {hasSavedGeometry || hasSavedCoordinates ? (
              <div className="pt-1">
                <RouteMap
                  sourceLabel={trip.source}
                  destinationLabel={trip.destination}
                  sourceCoordinates={trip.sourceCoordinates}
                  destinationCoordinates={trip.destinationCoordinates}
                  routes={hasSavedGeometry ? [{ geometry: trip.routeGeometry }] : []}
                  selectedRouteIndex={0}
                  heightClass="h-56 sm:h-64"
                />
              </div>
            ) : (
              <div className="rounded-lg bg-slate-900/60 border border-slate-800/80 px-3 py-2.5 text-[11px] text-slate-400">
                Saved route map geometry is unavailable for this trip (created via manual planning or before route mapping was enabled).
              </div>
            )}
          </div>

          {/* Load & Distance Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-4">
              <div className="flex items-center gap-2 text-slate-400 text-[11px] font-medium">
                <Package className="w-3.5 h-3.5 text-sky-400" />
                <span>Cargo Weight</span>
              </div>
              <p className="text-sm font-semibold font-mono text-white mt-1.5">
                {typeof trip.cargoWeight === 'number'
                  ? `${trip.cargoWeight.toLocaleString()} kg`
                  : '—'}
              </p>
            </div>

            <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-4">
              <div className="flex items-center gap-2 text-slate-400 text-[11px] font-medium">
                <Route className="w-3.5 h-3.5 text-sky-400" />
                <span>Planned Distance</span>
              </div>
              <p className="text-sm font-semibold font-mono text-white mt-1.5">
                {hasPlannedDistance
                  ? `${trip.plannedDistance.toLocaleString()} km`
                  : 'Not planned'}
              </p>
              {distanceVariance !== null && (
                <p className="text-[11px] font-mono text-slate-400 mt-1">
                  Actual vs Planned:{' '}
                  <span
                    className={
                      distanceVariance > 0
                        ? 'text-amber-300'
                        : distanceVariance < 0
                          ? 'text-emerald-300'
                          : 'text-slate-200'
                    }
                  >
                    {distanceVariance > 0 ? `+${distanceVariance}` : distanceVariance} km
                  </span>
                </p>
              )}
            </div>

            <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-4">
              <div className="flex items-center gap-2 text-slate-400 text-[11px] font-medium">
                <Clock className="w-3.5 h-3.5 text-sky-400" />
                <span>Estimated Duration</span>
              </div>
              <p className="text-sm font-semibold text-white mt-1.5">
                {hasEstimatedDuration
                  ? formatDurationMinutes(trip.estimatedDuration)
                  : 'Not recorded'}
              </p>
            </div>
          </div>

          {/* Assigned Vehicle & Driver */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <Truck className="w-3.5 h-3.5 text-sky-400" />
                <span>Assigned Vehicle</span>
              </div>
              {trip.vehicle ? (
                <dl className="space-y-1.5">
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Registration</dt>
                    <dd className="font-mono font-semibold text-white">
                      {trip.vehicle.registrationNumber}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Model / Type</dt>
                    <dd className="text-slate-200 text-right">
                      {trip.vehicle.model} ({trip.vehicle.type})
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Max Capacity</dt>
                    <dd className="font-mono text-slate-200">
                      {typeof trip.vehicle.maxLoadCapacity === 'number'
                        ? `${trip.vehicle.maxLoadCapacity.toLocaleString()} kg`
                        : '—'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2 items-center">
                    <dt className="text-slate-500">Status</dt>
                    <dd>
                      <StatusBadge status={trip.vehicle.status} text={trip.vehicle.status} size="xs" />
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="text-slate-400">Vehicle reference unavailable.</p>
              )}
            </div>

            <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <User className="w-3.5 h-3.5 text-sky-400" />
                <span>Assigned Driver</span>
              </div>
              {trip.driver ? (
                <dl className="space-y-1.5">
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Name</dt>
                    <dd className="font-semibold text-white text-right">
                      {trip.driver.name}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Licence Category</dt>
                    <dd className="text-slate-200 text-right">
                      {trip.driver.licenseCategory}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Licence Expiry</dt>
                    <dd className="text-slate-200">
                      {formatDateUtc(trip.driver.licenseExpiryDate)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2 items-center">
                    <dt className="text-slate-500">Status</dt>
                    <dd>
                      <StatusBadge status={trip.driver.status} text={trip.driver.status} size="xs" />
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="text-slate-400">Driver reference unavailable.</p>
              )}
            </div>
          </div>

          {/* Lifecycle Timeline (recorded events only) */}
          <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-4 space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Lifecycle Timeline
            </p>
            <ol className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <li className="rounded-lg bg-slate-900/70 border border-slate-800 p-3">
                <p className="text-[11px] font-semibold text-slate-200">1. Draft Created</p>
                <p className="text-[11px] text-slate-400 mt-0.5">{formatDateTime(trip.createdAt)}</p>
              </li>

              <li
                className={`rounded-lg border p-3 ${
                  trip.dispatchedAt
                    ? 'bg-sky-500/10 border-sky-500/30'
                    : 'bg-slate-900/40 border-slate-800/70'
                }`}
              >
                <p className={`text-[11px] font-semibold ${trip.dispatchedAt ? 'text-sky-300' : 'text-slate-500'}`}>
                  2. Dispatched
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {trip.dispatchedAt ? formatDateTime(trip.dispatchedAt) : 'Not recorded'}
                </p>
              </li>

              <li
                className={`rounded-lg border p-3 ${
                  trip.completedAt
                    ? 'bg-emerald-500/10 border-emerald-500/30'
                    : trip.cancelledAt
                      ? 'bg-rose-500/10 border-rose-500/30'
                      : 'bg-slate-900/40 border-slate-800/70'
                }`}
              >
                <p
                  className={`text-[11px] font-semibold ${
                    trip.completedAt
                      ? 'text-emerald-300'
                      : trip.cancelledAt
                        ? 'text-rose-300'
                        : 'text-slate-500'
                  }`}
                >
                  {trip.cancelledAt ? '3. Cancelled' : '3. Completed'}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {trip.completedAt
                    ? formatDateTime(trip.completedAt)
                    : trip.cancelledAt
                      ? formatDateTime(trip.cancelledAt)
                      : 'Not recorded'}
                </p>
              </li>
            </ol>

            {trip.status === 'Cancelled' && trip.cancellationReason && (
              <div className="rounded-lg bg-rose-500/10 border border-rose-500/25 p-3 text-rose-200">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-rose-300 block mb-0.5">
                  Cancellation Reason
                </span>
                <span>{trip.cancellationReason}</span>
              </div>
            )}
          </div>

          {/* Completion & Odometer Telemetry */}
          <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-4 space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Odometer &amp; Fuel Telemetry
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <p className="text-slate-500 text-[11px]">Initial Odometer</p>
                <p className="text-slate-100 font-mono font-medium mt-0.5">
                  {typeof trip.initialOdometer === 'number' && Number.isFinite(trip.initialOdometer)
                    ? `${trip.initialOdometer.toLocaleString()} km`
                    : 'Not recorded'}
                </p>
              </div>
              <div>
                <p className="text-slate-500 text-[11px]">Final Odometer</p>
                <p className="text-slate-100 font-mono font-medium mt-0.5">
                  {typeof trip.finalOdometer === 'number' && Number.isFinite(trip.finalOdometer)
                    ? `${trip.finalOdometer.toLocaleString()} km`
                    : 'Not recorded'}
                </p>
              </div>
              <div>
                <p className="text-slate-500 text-[11px]">Actual Distance</p>
                <p className="text-slate-100 font-mono font-medium mt-0.5">
                  {typeof trip.actualDistance === 'number' && Number.isFinite(trip.actualDistance)
                    ? `${trip.actualDistance.toLocaleString()} km`
                    : 'Not recorded'}
                </p>
              </div>
              <div>
                <p className="text-slate-500 text-[11px]">Fuel Consumed</p>
                <p className="text-slate-100 font-mono font-medium mt-0.5">
                  {hasCompletionMetrics && typeof trip.fuelConsumed === 'number' && Number.isFinite(trip.fuelConsumed)
                    ? `${trip.fuelConsumed.toLocaleString()} L`
                    : 'Not recorded'}
                </p>
              </div>
            </div>
          </div>

          {/* Timestamps */}
          <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex items-start gap-2">
              <Calendar className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-slate-500 text-[11px]">Created At</p>
                <p className="text-slate-200 mt-0.5">{formatDateTime(trip.createdAt)}</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <Calendar className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-slate-500 text-[11px]">Last Updated</p>
                <p className="text-slate-200 mt-0.5">{formatDateTime(trip.updatedAt)}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-800 bg-slate-950/40 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
