import { useState, useEffect, useRef } from 'react';
import { X, AlertCircle, Loader2, Ban, AlertTriangle } from 'lucide-react';
import { cancelTrip } from '../../services/tripService.js';
import { StatusBadge } from '../StatusBadge.jsx';

/**
 * Reusable cancellation dialog supporting both Draft and Dispatched trips.
 * Follows the backend contract:
 * - Draft: requires cancellationReason only; leaves resource statuses unchanged.
 * - Dispatched: requires cancellationReason plus either finalOdometer & fuelConsumed
 *   or explicit noMovementOccurred confirmation.
 */
export const CancelTripDialog = ({
  isOpen,
  trip,
  onClose,
  onSuccess,
  onConflictRefresh
}) => {
  const [cancellationReason, setCancellationReason] = useState('');
  const [movementMode, setMovementMode] = useState('no_movement');
  const [finalOdometer, setFinalOdometer] = useState('');
  const [fuelConsumed, setFuelConsumed] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [apiError, setApiError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isSubmittingRef = useRef(false);
  const reasonInputRef = useRef(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    setCancellationReason('');
    setMovementMode('no_movement');
    setFinalOdometer('');
    setFuelConsumed('');
    setFieldErrors({});
    setApiError(null);

    requestAnimationFrame(() => {
      reasonInputRef.current?.focus();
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

  const isDispatched = trip.status === 'Dispatched';
  const hasInitialOdometer =
    typeof trip.initialOdometer === 'number' && Number.isFinite(trip.initialOdometer);

  const validate = () => {
    const errors = {};
    const trimmedReason = cancellationReason.trim();

    if (trimmedReason.length < 3) {
      errors.cancellationReason = 'Please provide a cancellation reason (at least 3 characters).';
    } else if (trimmedReason.length > 500) {
      errors.cancellationReason = 'Cancellation reason cannot exceed 500 characters.';
    }

    if (isDispatched && movementMode === 'partial_journey') {
      const parsedOdo = finalOdometer.trim() !== '' ? Number(finalOdometer) : NaN;
      if (finalOdometer.trim() === '' || !Number.isFinite(parsedOdo) || parsedOdo < 0) {
        errors.finalOdometer = 'Final odometer must be a valid non-negative number.';
      } else if (hasInitialOdometer && parsedOdo < trip.initialOdometer) {
        errors.finalOdometer = `Final odometer cannot be below initial odometer (${trip.initialOdometer.toLocaleString()} km).`;
      }

      const parsedFuel = fuelConsumed.trim() !== '' ? Number(fuelConsumed) : NaN;
      if (fuelConsumed.trim() === '' || !Number.isFinite(parsedFuel) || parsedFuel < 0) {
        errors.fuelConsumed = 'Fuel consumed must be a valid non-negative number.';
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
        cancellationReason: cancellationReason.trim()
      };

      if (isDispatched) {
        if (movementMode === 'no_movement') {
          payload.noMovementOccurred = true;
        } else {
          payload.finalOdometer = Number(finalOdometer);
          payload.fuelConsumed = Number(fuelConsumed);
        }
      }

      const result = await cancelTrip(trip._id, payload);
      onSuccess(result);
    } catch (err) {
      setApiError(
        err?.message || 'Unable to cancel trip. Please review the entered details and trip status.'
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
        aria-labelledby="cancel-trip-title"
        className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
      >
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5">
            <h2 id="cancel-trip-title" className="text-base font-semibold text-white">
              Cancel {trip.status} Trip
            </h2>
            <StatusBadge status={trip.status} text={trip.status} size="xs" />
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close cancellation dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-6 space-y-4 overflow-y-auto text-xs">
          <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-3.5 space-y-1">
            <p className="font-semibold text-white">
              {trip.source} &rarr; {trip.destination}
            </p>
            <p className="text-slate-400">
              {trip.vehicle?.registrationNumber || 'Vehicle'} &middot; {trip.driver?.name || 'Driver'}
            </p>
          </div>

          <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-200 leading-relaxed">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              {isDispatched
                ? 'Cancelling this Dispatched trip preserves trip history and safely releases the assigned vehicle and driver when no other active trip or restriction applies.'
                : 'Cancelling this Draft trip preserves historical records and leaves vehicle and driver statuses unchanged.'}
            </span>
          </div>

          {apiError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 leading-relaxed"
            >
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{apiError}</span>
            </div>
          )}

          <div>
            <label htmlFor="trip-cancel-reason" className="block font-medium text-slate-300 mb-1.5">
              Cancellation Reason <span className="text-rose-400">*</span>
            </label>
            <textarea
              ref={reasonInputRef}
              id="trip-cancel-reason"
              rows={3}
              maxLength={500}
              value={cancellationReason}
              onChange={(e) => {
                setCancellationReason(e.target.value);
                if (fieldErrors.cancellationReason) {
                  setFieldErrors((prev) => ({ ...prev, cancellationReason: undefined }));
                }
                if (apiError) setApiError(null);
              }}
              disabled={isSubmitting}
              placeholder="Explain why this trip is being cancelled..."
              className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border text-white placeholder-slate-500 focus:outline-none focus:ring-2 ${
                fieldErrors.cancellationReason
                  ? 'border-rose-500/60 focus:ring-rose-500/30'
                  : 'border-slate-800 focus:ring-sky-500/30 focus:border-sky-500'
              }`}
            />
            {fieldErrors.cancellationReason && (
              <p className="mt-1 text-[11px] text-rose-400">{fieldErrors.cancellationReason}</p>
            )}
          </div>

          {isDispatched && (
            <fieldset className="space-y-3 rounded-xl bg-slate-950/50 border border-slate-800 p-4">
              <legend className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 px-1">
                Odometer Resolution (Starting: {hasInitialOdometer ? `${trip.initialOdometer.toLocaleString()} km` : 'Not recorded'})
              </legend>

              <div className="space-y-2">
                <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-800 bg-slate-900/70 cursor-pointer">
                  <input
                    type="radio"
                    name="cancel-movement-mode"
                    value="no_movement"
                    checked={movementMode === 'no_movement'}
                    onChange={() => {
                      setMovementMode('no_movement');
                      setFieldErrors((prev) => ({
                        ...prev,
                        finalOdometer: undefined,
                        fuelConsumed: undefined
                      }));
                    }}
                    disabled={isSubmitting}
                    className="mt-0.5 accent-sky-500"
                  />
                  <div>
                    <div className="font-semibold text-slate-100">No vehicle movement occurred</div>
                    <div className="text-[11px] text-slate-400">
                      Confirms odometer remained at starting reading ({hasInitialOdometer ? `${trip.initialOdometer.toLocaleString()} km` : 'initial odometer'}).
                    </div>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-800 bg-slate-900/70 cursor-pointer">
                  <input
                    type="radio"
                    name="cancel-movement-mode"
                    value="partial_journey"
                    checked={movementMode === 'partial_journey'}
                    onChange={() => setMovementMode('partial_journey')}
                    disabled={isSubmitting}
                    className="mt-0.5 accent-sky-500"
                  />
                  <div>
                    <div className="font-semibold text-slate-100">Partial journey occurred</div>
                    <div className="text-[11px] text-slate-400">
                      Record actual final odometer and fuel consumed before releasing the vehicle.
                    </div>
                  </div>
                </label>
              </div>

              {movementMode === 'partial_journey' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label htmlFor="cancel-final-odometer" className="block font-medium text-slate-300 mb-1">
                      Final Odometer (km) <span className="text-rose-400">*</span>
                    </label>
                    <input
                      id="cancel-final-odometer"
                      type="number"
                      min={hasInitialOdometer ? trip.initialOdometer : 0}
                      step="any"
                      value={finalOdometer}
                      onChange={(e) => {
                        setFinalOdometer(e.target.value);
                        if (fieldErrors.finalOdometer) {
                          setFieldErrors((prev) => ({ ...prev, finalOdometer: undefined }));
                        }
                      }}
                      disabled={isSubmitting}
                      placeholder={hasInitialOdometer ? `>= ${trip.initialOdometer}` : 'Actual km'}
                      className={`w-full px-3 py-2 rounded-lg bg-slate-900 border font-mono text-white focus:outline-none ${
                        fieldErrors.finalOdometer ? 'border-rose-500/60' : 'border-slate-800 focus:border-sky-500'
                      }`}
                    />
                    {fieldErrors.finalOdometer && (
                      <p className="mt-1 text-[11px] text-rose-400">{fieldErrors.finalOdometer}</p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="cancel-fuel-consumed" className="block font-medium text-slate-300 mb-1">
                      Fuel Consumed (L) <span className="text-rose-400">*</span>
                    </label>
                    <input
                      id="cancel-fuel-consumed"
                      type="number"
                      min="0"
                      step="any"
                      value={fuelConsumed}
                      onChange={(e) => {
                        setFuelConsumed(e.target.value);
                        if (fieldErrors.fuelConsumed) {
                          setFieldErrors((prev) => ({ ...prev, fuelConsumed: undefined }));
                        }
                      }}
                      disabled={isSubmitting}
                      placeholder="e.g., 4.5"
                      className={`w-full px-3 py-2 rounded-lg bg-slate-900 border font-mono text-white focus:outline-none ${
                        fieldErrors.fuelConsumed ? 'border-rose-500/60' : 'border-slate-800 focus:border-sky-500'
                      }`}
                    />
                    {fieldErrors.fuelConsumed && (
                      <p className="mt-1 text-[11px] text-rose-400">{fieldErrors.fuelConsumed}</p>
                    )}
                  </div>
                </div>
              )}
            </fieldset>
          )}

          <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors disabled:opacity-50"
            >
              Keep Trip
            </button>

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl font-semibold bg-rose-600 hover:bg-rose-500 text-white shadow-md shadow-rose-600/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Ban className="w-3.5 h-3.5" />
              )}
              <span>{isSubmitting ? 'Cancelling...' : 'Confirm Cancellation'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
