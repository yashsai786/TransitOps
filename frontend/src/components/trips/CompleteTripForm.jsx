import { useState, useEffect, useRef } from 'react';
import { X, AlertCircle, Loader2, CheckCircle2, Gauge } from 'lucide-react';
import { completeTrip } from '../../services/tripService.js';
import { useAuth } from '../../hooks/useAuth.js';
import { StatusBadge } from '../StatusBadge.jsx';

const formatDateTime = (value) => {
  if (!value) {
    return 'Not recorded';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return 'Not recorded';
  }
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

/**
 * Reusable modal form for completing a Dispatched trip with actual final odometer
 * and fuel consumed readings. Backend remains authoritative for validation and release.
 */
export const CompleteTripForm = ({
  isOpen,
  trip,
  onClose,
  onSuccess,
  onConflictRefresh
}) => {
  const { hasAnyPermission } = useAuth();
  const canRecordRevenue = hasAnyPermission(['finance:read', 'expenses:manage']);

  const [finalOdometer, setFinalOdometer] = useState('');
  const [fuelConsumed, setFuelConsumed] = useState('');
  const [actualRevenue, setActualRevenue] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [apiError, setApiError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isSubmittingRef = useRef(false);
  const odometerInputRef = useRef(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    setFinalOdometer('');
    setFuelConsumed('');
    setActualRevenue('');
    setFieldErrors({});
    setApiError(null);

    requestAnimationFrame(() => {
      odometerInputRef.current?.focus();
    });
  }, [isOpen, trip?._id]);

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen || !trip) {
    return null;
  }

  const hasInitialOdometer =
    typeof trip.initialOdometer === 'number' && Number.isFinite(trip.initialOdometer);

  const parsedFinalOdometer =
    finalOdometer.trim() !== '' ? Number(finalOdometer) : NaN;
  const isFinalOdometerValidNumber =
    Number.isFinite(parsedFinalOdometer) && parsedFinalOdometer >= 0;

  const actualDistancePreview =
    hasInitialOdometer &&
    isFinalOdometerValidNumber &&
    parsedFinalOdometer >= trip.initialOdometer
      ? parsedFinalOdometer - trip.initialOdometer
      : null;

  const validate = () => {
    const errors = {};

    if (finalOdometer.trim() === '' || !Number.isFinite(parsedFinalOdometer) || parsedFinalOdometer < 0) {
      errors.finalOdometer = 'Final odometer must be a valid non-negative number.';
    } else if (hasInitialOdometer && parsedFinalOdometer < trip.initialOdometer) {
      errors.finalOdometer = `Final odometer cannot be below initial odometer (${trip.initialOdometer.toLocaleString()} km).`;
    }

    const parsedFuel = fuelConsumed.trim() !== '' ? Number(fuelConsumed) : NaN;
    if (fuelConsumed.trim() === '' || !Number.isFinite(parsedFuel) || parsedFuel < 0) {
      errors.fuelConsumed = 'Fuel consumed must be a valid non-negative number.';
    }

    if (canRecordRevenue && actualRevenue.trim() !== '') {
      const parsedRevenue = Number(actualRevenue);
      if (!Number.isFinite(parsedRevenue) || parsedRevenue < 0) {
        errors.actualRevenue = 'Actual revenue must be a valid non-negative number.';
      }
    }

    return errors;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSubmittingRef.current) {
      return;
    }

    const errors = validate();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setApiError(null);

    try {
      const payload = {
        finalOdometer: parsedFinalOdometer,
        fuelConsumed: Number(fuelConsumed)
      };
      if (canRecordRevenue && actualRevenue.trim() !== '') {
        payload.actualRevenue = Math.round(Number(actualRevenue) * 100) / 100;
      }
      const result = await completeTrip(trip._id, payload);
      onSuccess(result);
    } catch (err) {
      setApiError(
        err?.message || 'Unable to complete trip. Please verify odometer and trip status.'
      );
      if (err?.status === 409 || err?.status === 404) {
        onConflictRefresh?.();
      }
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="complete-trip-title"
        className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
      >
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5">
            <h2 id="complete-trip-title" className="text-base font-semibold text-white">
              Complete Trip
            </h2>
            <StatusBadge status={trip.status} text={trip.status} size="xs" />
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close completion form"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-6 space-y-4 overflow-y-auto text-xs">
          {/* Read-Only Trip Context */}
          <dl className="rounded-xl bg-slate-950/60 border border-slate-800 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <dt className="text-slate-500 text-[11px]">Route</dt>
              <dd className="text-white font-semibold mt-0.5">
                {trip.source} &rarr; {trip.destination}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 text-[11px]">Vehicle</dt>
              <dd className="text-slate-200 font-mono mt-0.5">
                {trip.vehicle ? `${trip.vehicle.registrationNumber} (${trip.vehicle.model})` : 'Not recorded'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 text-[11px]">Driver</dt>
              <dd className="text-slate-200 mt-0.5">{trip.driver?.name || 'Not recorded'}</dd>
            </div>
            <div>
              <dt className="text-slate-500 text-[11px]">Starting Odometer</dt>
              <dd className="text-slate-200 font-mono mt-0.5">
                {hasInitialOdometer ? `${trip.initialOdometer.toLocaleString()} km` : 'Not recorded'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 text-[11px]">Planned Distance</dt>
              <dd className="text-slate-200 font-mono mt-0.5">
                {typeof trip.plannedDistance === 'number' && trip.plannedDistance > 0
                  ? `${trip.plannedDistance.toLocaleString()} km`
                  : 'Not planned'}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-slate-500 text-[11px]">Dispatched At</dt>
              <dd className="text-slate-200 mt-0.5">{formatDateTime(trip.dispatchedAt)}</dd>
            </div>
          </dl>

          {apiError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 leading-relaxed"
            >
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{apiError}</span>
            </div>
          )}

          {/* Editable Completion Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="complete-final-odometer" className="block font-medium text-slate-300 mb-1.5">
                Final Odometer (km) <span className="text-rose-400">*</span>
              </label>
              <input
                ref={odometerInputRef}
                id="complete-final-odometer"
                type="number"
                min={hasInitialOdometer ? trip.initialOdometer : 0}
                step="any"
                value={finalOdometer}
                onChange={(e) => {
                  setFinalOdometer(e.target.value);
                  if (fieldErrors.finalOdometer) {
                    setFieldErrors((prev) => ({ ...prev, finalOdometer: undefined }));
                  }
                  if (apiError) setApiError(null);
                }}
                disabled={isSubmitting}
                placeholder={hasInitialOdometer ? `>= ${trip.initialOdometer}` : 'e.g., 10185'}
                className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border font-mono text-white placeholder-slate-500 focus:outline-none focus:ring-2 ${
                  fieldErrors.finalOdometer
                    ? 'border-rose-500/60 focus:ring-rose-500/30'
                    : 'border-slate-800 focus:ring-sky-500/30 focus:border-sky-500'
                }`}
              />
              {fieldErrors.finalOdometer && (
                <p className="mt-1 text-[11px] text-rose-400">{fieldErrors.finalOdometer}</p>
              )}
            </div>

            <div>
              <label htmlFor="complete-fuel-consumed" className="block font-medium text-slate-300 mb-1.5">
                Actual Fuel Consumed (L) <span className="text-rose-400">*</span>
              </label>
              <input
                id="complete-fuel-consumed"
                type="number"
                min="0"
                step="any"
                value={fuelConsumed}
                onChange={(e) => {
                  setFuelConsumed(e.target.value);
                  if (fieldErrors.fuelConsumed) {
                    setFieldErrors((prev) => ({ ...prev, fuelConsumed: undefined }));
                  }
                  if (apiError) setApiError(null);
                }}
                disabled={isSubmitting}
                placeholder="e.g., 15"
                className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border font-mono text-white placeholder-slate-500 focus:outline-none focus:ring-2 ${
                  fieldErrors.fuelConsumed
                    ? 'border-rose-500/60 focus:ring-rose-500/30'
                    : 'border-slate-800 focus:ring-sky-500/30 focus:border-sky-500'
                }`}
              />
              {fieldErrors.fuelConsumed && (
                <p className="mt-1 text-[11px] text-rose-400">{fieldErrors.fuelConsumed}</p>
              )}
            </div>
          </div>

          {canRecordRevenue && (
            <div>
              <label htmlFor="complete-actual-revenue" className="block font-medium text-slate-300 mb-1.5">
                Actual Trip Revenue (INR) <span className="text-slate-500 font-normal">(Optional)</span>
              </label>
              <input
                id="complete-actual-revenue"
                type="number"
                min="0"
                step="0.01"
                value={actualRevenue}
                onChange={(e) => {
                  setActualRevenue(e.target.value);
                  if (fieldErrors.actualRevenue) {
                    setFieldErrors((prev) => ({ ...prev, actualRevenue: undefined }));
                  }
                  if (apiError) setApiError(null);
                }}
                disabled={isSubmitting}
                placeholder="Leave blank if unbilled"
                className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border font-mono text-white placeholder-slate-500 focus:outline-none focus:ring-2 ${
                  fieldErrors.actualRevenue
                    ? 'border-rose-500/60 focus:ring-rose-500/30'
                    : 'border-slate-800 focus:ring-sky-500/30 focus:border-sky-500'
                }`}
              />
              {fieldErrors.actualRevenue && (
                <p className="mt-1 text-[11px] text-rose-400">{fieldErrors.actualRevenue}</p>
              )}
            </div>
          )}

          {/* Live Actual Distance Preview */}
          <div className="rounded-xl bg-slate-950/50 border border-slate-800 p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-slate-300">
              <Gauge className="w-4 h-4 text-sky-400 shrink-0" />
              <span>Calculated Actual Distance</span>
            </div>
            <span className="font-mono font-semibold text-white">
              {actualDistancePreview !== null
                ? `${actualDistancePreview.toLocaleString()} km`
                : '—'}
            </span>
          </div>

          <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors disabled:opacity-50"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-600/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>{isSubmitting ? 'Completing...' : 'Confirm Completion'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
