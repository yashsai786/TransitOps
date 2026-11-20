import { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  AlertCircle,
  Loader2,
  Save,
  Plus,
  Fuel,
  Truck,
  Route as RouteIcon
} from 'lucide-react';
import {
  createFuelLog,
  updateFuelLog,
  calculateCostPerLitre
} from '../../services/fuelService.js';
import { getVehicles } from '../../services/vehicleService.js';
import { getTrips } from '../../services/tripService.js';
import { useAuth } from '../../hooks/useAuth.js';

const getTodayDateString = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const toDateInputValue = (value) => {
  if (!value) {
    return getTodayDateString();
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return getTodayDateString();
  }
  return date.toISOString().slice(0, 10);
};

const getInitialFormState = (initialLog) => ({
  vehicle:
    initialLog?.vehicle?._id ||
    (typeof initialLog?.vehicle === 'string' ? initialLog.vehicle : ''),
  trip:
    initialLog?.trip?._id ||
    (typeof initialLog?.trip === 'string' ? initialLog.trip : ''),
  liters:
    initialLog?.liters !== undefined && initialLog?.liters !== null
      ? String(initialLog.liters)
      : '',
  cost:
    initialLog?.cost !== undefined && initialLog?.cost !== null
      ? String(initialLog.cost)
      : '',
  date: toDateInputValue(initialLog?.date)
});

const mapFuelApiError = (error) => {
  if (!error) {
    return null;
  }
  if (error.isNetworkError || error.status === 0 || error.status >= 500) {
    return 'Unable to reach the fuel service right now. Your entered details have been preserved.';
  }
  if (error.status === 403) {
    return 'You do not have permission to create or edit fuel purchase logs.';
  }
  if (error.status === 409 || error.status === 404 || error.status === 400) {
    return error.message || 'Unable to save fuel log.';
  }
  return 'Unable to save fuel log. Please verify your entries and try again.';
};

/**
 * Reusable modal form for recording or correcting fuel purchase logs.
 * Keeps FuelLog (purchased fuel) distinct from Trip.fuelConsumed and Expense records.
 */
export const FuelLogForm = ({
  isOpen,
  initialLog = null,
  onClose,
  onSuccess
}) => {
  const { hasAnyPermission } = useAuth();
  const canReadVehicles = hasAnyPermission(['vehicles:read', 'vehicles:manage']);
  const canReadTrips = hasAnyPermission(['trips:read', 'trips:manage']);

  const isEditMode = Boolean(initialLog?._id);

  const initialSnapshot = useMemo(
    () => getInitialFormState(initialLog),
    [initialLog]
  );

  const [formData, setFormData] = useState(initialSnapshot);
  const [fieldErrors, setFieldErrors] = useState({});
  const [apiError, setApiError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  const [vehicles, setVehicles] = useState([]);
  const [vehiclesLoading, setVehiclesLoading] = useState(false);
  const [vehiclesError, setVehiclesError] = useState(null);

  const [vehicleTrips, setVehicleTrips] = useState([]);
  const [tripsLoading, setTripsLoading] = useState(false);
  const [tripsError, setTripsError] = useState(null);

  const isSubmittingRef = useRef(false);
  const firstInputRef = useRef(null);
  const idempotencyKeyRef = useRef(null);

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    setFormData(initialSnapshot);
    setFieldErrors({});
    setApiError(null);
    setShowDiscardConfirm(false);
    idempotencyKeyRef.current =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `fuel-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    if (canReadVehicles) {
      const controller = new AbortController();
      setVehiclesLoading(true);
      setVehiclesError(null);

      getVehicles(
        { limit: 100, sortBy: 'registrationNumber', sortOrder: 'asc' },
        { signal: controller.signal }
      )
        .then((res) => {
          setVehicles(res.vehicles || []);
        })
        .catch((err) => {
          if (err?.code === 'ERR_CANCELED' || controller.signal.aborted) {
            return;
          }
          setVehiclesError(err?.message || 'Unable to load vehicles.');
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setVehiclesLoading(false);
          }
        });

      requestAnimationFrame(() => {
        firstInputRef.current?.focus();
      });

      return () => controller.abort();
    }

    if (initialLog?.vehicle && typeof initialLog.vehicle === 'object') {
      setVehicles([initialLog.vehicle]);
    } else {
      setVehicles([]);
    }

    requestAnimationFrame(() => {
      firstInputRef.current?.focus();
    });

    return undefined;
  }, [isOpen, initialSnapshot, canReadVehicles, initialLog]);

  // Fetch associated trips whenever selected vehicle changes
  useEffect(() => {
    if (!isOpen || !formData.vehicle || !canReadTrips) {
      setVehicleTrips(
        initialLog?.trip && typeof initialLog.trip === 'object' ? [initialLog.trip] : []
      );
      return undefined;
    }

    const controller = new AbortController();
    setTripsLoading(true);
    setTripsError(null);

    getTrips(
      { vehicleId: formData.vehicle, limit: 50, sortBy: 'createdAt', sortOrder: 'desc' },
      { signal: controller.signal }
    )
      .then((res) => {
        const fetched = res.trips || [];
        setVehicleTrips(fetched);

        setFormData((prev) => {
          if (!prev.trip) {
            return prev;
          }
          const stillValid = fetched.some((t) => t._id === prev.trip);
          return stillValid ? prev : { ...prev, trip: '' };
        });
      })
      .catch((err) => {
        if (err?.code === 'ERR_CANCELED' || controller.signal.aborted) {
          return;
        }
        setTripsError(err?.message || 'Unable to load trips for selected vehicle.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setTripsLoading(false);
        }
      });

    return () => controller.abort();
  }, [isOpen, formData.vehicle, canReadTrips, initialLog]);

  const isDirty = useMemo(() => {
    return (
      formData.vehicle !== initialSnapshot.vehicle ||
      formData.trip !== initialSnapshot.trip ||
      formData.liters !== initialSnapshot.liters ||
      formData.cost !== initialSnapshot.cost ||
      formData.date !== initialSnapshot.date
    );
  }, [formData, initialSnapshot]);

  const derivedCostPerLitre = useMemo(() => {
    const parsedCost = Number(formData.cost);
    const parsedLiters = Number(formData.liters);
    return calculateCostPerLitre(parsedCost, parsedLiters);
  }, [formData.cost, formData.liters]);

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isSubmitting) {
        if (isDirty) {
          setShowDiscardConfirm(true);
        } else {
          onClose();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isDirty, isSubmitting, onClose]);

  if (!isOpen) {
    return null;
  }

  const handleRequestClose = () => {
    if (isSubmitting) {
      return;
    }
    if (isDirty) {
      setShowDiscardConfirm(true);
      return;
    }
    onClose();
  };

  const handleFieldChange = (field, value) => {
    setFormData((prev) => {
      const next = { ...prev, [field]: value };
      if (field === 'vehicle' && value !== prev.vehicle) {
        next.trip = '';
      }
      return next;
    });
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    if (apiError) {
      setApiError(null);
    }
  };

  const validateForm = () => {
    const errors = {};

    if (!formData.vehicle) {
      errors.vehicle = 'Please select a vehicle.';
    }

    const parsedLiters = Number(formData.liters);
    if (formData.liters.trim() === '' || !Number.isFinite(parsedLiters) || parsedLiters < 0.01) {
      errors.liters = 'Fuel quantity must be greater than 0 (minimum 0.01 L).';
    }

    const parsedCost = Number(formData.cost);
    if (formData.cost.trim() === '' || !Number.isFinite(parsedCost) || parsedCost < 0) {
      errors.cost = 'Total purchase cost must be a valid non-negative INR amount.';
    }

    if (!formData.date) {
      errors.date = 'Purchase date is required.';
    } else if (formData.date > getTodayDateString()) {
      errors.date = 'Purchase date cannot be in the future.';
    }

    return errors;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (isSubmittingRef.current) {
      return;
    }

    const errors = validateForm();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setApiError(null);

    try {
      const payload = {
        vehicle: formData.vehicle,
        trip: formData.trip || null,
        liters: Number(formData.liters),
        cost: Number(formData.cost),
        date: formData.date
      };

      const result = isEditMode
        ? await updateFuelLog(initialLog._id, payload)
        : await createFuelLog(payload, { idempotencyKey: idempotencyKeyRef.current });

      onSuccess(result);
    } catch (err) {
      setApiError(mapFuelApiError(err));
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const maxDate = getTodayDateString();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          handleRequestClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="fuel-form-title"
        className="w-full max-w-xl rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
      >
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-400">
              <Fuel className="w-4 h-4" />
            </div>
            <div>
              <h2 id="fuel-form-title" className="text-base font-semibold text-white">
                {isEditMode ? 'Edit Fuel Purchase Log' : 'Record Fuel Purchase'}
              </h2>
              <p className="text-xs text-slate-400">
                Record actual purchased litres and INR cost without altering trip odometer or consumption metrics.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleRequestClose}
            disabled={isSubmitting}
            aria-label="Close fuel log form"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-6 space-y-4 overflow-y-auto text-xs">
          {apiError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 leading-relaxed"
            >
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{apiError}</span>
            </div>
          )}

          {/* Vehicle Selector */}
          <div>
            <label htmlFor="fuel-vehicle" className="flex items-center gap-1.5 font-medium text-slate-300 mb-1.5">
              <Truck className="w-3.5 h-3.5 text-sky-400" />
              <span>Vehicle <span className="text-rose-400">*</span></span>
              {vehiclesLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />}
            </label>
            <select
              ref={firstInputRef}
              id="fuel-vehicle"
              value={formData.vehicle}
              onChange={(e) => handleFieldChange('vehicle', e.target.value)}
              disabled={isSubmitting || vehiclesLoading}
              className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border text-slate-100 focus:outline-none focus:ring-2 ${
                fieldErrors.vehicle
                  ? 'border-rose-500/60 focus:ring-rose-500/30'
                  : 'border-slate-800 focus:ring-sky-500/30 focus:border-sky-500'
              }`}
            >
              <option value="">
                {vehiclesLoading
                  ? 'Loading fleet vehicles...'
                  : !canReadVehicles && vehicles.length === 0
                    ? 'Vehicle directory requires vehicles:read permission'
                    : 'Select a vehicle...'}
              </option>
              {vehicles.map((v) => (
                <option key={v._id} value={v._id}>
                  {v.registrationNumber} — {v.model} ({v.type})
                </option>
              ))}
            </select>
            {vehiclesError && <p className="mt-1 text-[11px] text-rose-400">{vehiclesError}</p>}
            {fieldErrors.vehicle && <p className="mt-1 text-[11px] text-rose-400">{fieldErrors.vehicle}</p>}
          </div>

          {/* Optional Associated Trip */}
          <div>
            <label htmlFor="fuel-trip" className="flex items-center gap-1.5 font-medium text-slate-300 mb-1.5">
              <RouteIcon className="w-3.5 h-3.5 text-sky-400" />
              <span>Associated Trip <span className="text-slate-500">(optional)</span></span>
              {tripsLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />}
            </label>
            <select
              id="fuel-trip"
              value={formData.trip}
              onChange={(e) => handleFieldChange('trip', e.target.value)}
              disabled={isSubmitting || !formData.vehicle || tripsLoading}
              className="w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500 disabled:opacity-50"
            >
              <option value="">
                {!formData.vehicle
                  ? 'Select a vehicle first (optional trip)...'
                  : tripsLoading
                    ? 'Loading trips for selected vehicle...'
                    : 'Standalone purchase (no associated trip)'}
              </option>
              {vehicleTrips.map((t) => (
                <option key={t._id} value={t._id}>
                  {t.source} → {t.destination} ({t.status})
                </option>
              ))}
            </select>
            {tripsError && <p className="mt-1 text-[11px] text-amber-300">{tripsError}</p>}
          </div>

          {/* Quantity (L) & Total Cost (INR) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="fuel-liters" className="block font-medium text-slate-300 mb-1.5">
                Fuel Quantity (Litres) <span className="text-rose-400">*</span>
              </label>
              <input
                id="fuel-liters"
                type="number"
                min="0.01"
                step="any"
                value={formData.liters}
                onChange={(e) => handleFieldChange('liters', e.target.value)}
                disabled={isSubmitting}
                placeholder="e.g., 45.5"
                className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border font-mono text-white placeholder-slate-500 focus:outline-none focus:ring-2 ${
                  fieldErrors.liters
                    ? 'border-rose-500/60 focus:ring-rose-500/30'
                    : 'border-slate-800 focus:ring-sky-500/30 focus:border-sky-500'
                }`}
              />
              {fieldErrors.liters && <p className="mt-1 text-[11px] text-rose-400">{fieldErrors.liters}</p>}
            </div>

            <div>
              <label htmlFor="fuel-cost" className="block font-medium text-slate-300 mb-1.5">
                Total Purchase Cost (INR) <span className="text-rose-400">*</span>
              </label>
              <input
                id="fuel-cost"
                type="number"
                min="0"
                step="any"
                value={formData.cost}
                onChange={(e) => handleFieldChange('cost', e.target.value)}
                disabled={isSubmitting}
                placeholder="e.g., 4322.50"
                className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border font-mono text-white placeholder-slate-500 focus:outline-none focus:ring-2 ${
                  fieldErrors.cost
                    ? 'border-rose-500/60 focus:ring-rose-500/30'
                    : 'border-slate-800 focus:ring-sky-500/30 focus:border-sky-500'
                }`}
              />
              {fieldErrors.cost && <p className="mt-1 text-[11px] text-rose-400">{fieldErrors.cost}</p>}
            </div>
          </div>

          {/* Purchase Date & Read-only Cost Per Litre */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="fuel-date" className="block font-medium text-slate-300 mb-1.5">
                Purchase Date <span className="text-rose-400">*</span>
              </label>
              <input
                id="fuel-date"
                type="date"
                max={maxDate}
                value={formData.date}
                onChange={(e) => handleFieldChange('date', e.target.value)}
                disabled={isSubmitting}
                className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border text-slate-100 focus:outline-none focus:ring-2 ${
                  fieldErrors.date
                    ? 'border-rose-500/60 focus:ring-rose-500/30'
                    : 'border-slate-800 focus:ring-sky-500/30 focus:border-sky-500'
                }`}
              />
              {fieldErrors.date && <p className="mt-1 text-[11px] text-rose-400">{fieldErrors.date}</p>}
            </div>

            <div>
              <span className="block font-medium text-slate-300 mb-1.5">
                Calculated Cost per Litre (INR / L)
              </span>
              <div className="w-full px-3.5 py-2 rounded-xl bg-slate-950/40 border border-slate-800/80 font-mono text-slate-200">
                {derivedCostPerLitre !== null ? `₹${derivedCostPerLitre.toFixed(2)} / L` : '—'}
              </div>
            </div>
          </div>

          {showDiscardConfirm && (
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-amber-200">
              <span>You have unsaved changes. Discard and close?</span>
              <div className="flex items-center gap-2 self-end sm:self-auto">
                <button
                  type="button"
                  onClick={() => setShowDiscardConfirm(false)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
                >
                  Keep Editing
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold"
                >
                  Discard
                </button>
              </div>
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-800">
            <button
              type="button"
              onClick={handleRequestClose}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors disabled:opacity-50"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl font-semibold bg-sky-600 hover:bg-sky-500 text-white shadow-md shadow-sky-600/20 transition-colors disabled:opacity-50"
            >
              {isSubmitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : isEditMode ? (
                <Save className="w-3.5 h-3.5" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              <span>
                {isSubmitting
                  ? 'Saving...'
                  : isEditMode
                    ? 'Save Changes'
                    : 'Save Fuel Log'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
