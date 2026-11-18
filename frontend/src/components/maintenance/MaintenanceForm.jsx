import { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  AlertCircle,
  Loader2,
  Save,
  Plus,
  AlertTriangle,
  Truck,
  Info
} from 'lucide-react';
import {
  createMaintenanceLog,
  updateMaintenanceLog
} from '../../services/maintenanceService.js';
import { getVehicles } from '../../services/vehicleService.js';
import { StatusBadge } from '../StatusBadge.jsx';

const MAINTENANCE_TYPES = [
  'Routine Service',
  'Oil Change',
  'Brake Overhaul',
  'Engine Diagnostics',
  'Tire Replacement',
  'Transmission Repair',
  'Electrical Inspection',
  'Emergency Repair',
  'Other'
];

const toDateInputValue = (value) => {
  if (!value) {
    return new Date().toISOString().slice(0, 10);
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return new Date().toISOString().slice(0, 10);
  }
  return date.toISOString().slice(0, 10);
};

const getInitialFormState = (initialLog) => ({
  vehicle:
    initialLog?.vehicle?._id ||
    (typeof initialLog?.vehicle === 'string' ? initialLog.vehicle : ''),
  maintenanceType: initialLog?.maintenanceType || 'Routine Service',
  description: initialLog?.description || '',
  startDate: toDateInputValue(initialLog?.startDate),
  cost:
    initialLog?.cost !== undefined && initialLog?.cost !== null
      ? String(initialLog.cost)
      : ''
});

const mapMaintenanceApiError = (error) => {
  if (!error) {
    return null;
  }
  if (error.isNetworkError || error.status === 0 || error.status >= 500) {
    return 'Unable to reach the maintenance service right now. Your entered details have been preserved.';
  }
  if (error.status === 403) {
    return 'You do not have permission to create or edit maintenance work orders.';
  }
  if (error.status === 409 || error.status === 404 || error.status === 400) {
    return error.message || 'Unable to save maintenance work order.';
  }
  return 'Unable to save maintenance work order. Please verify your entries and try again.';
};

/**
 * Reusable modal form for creating a Scheduled maintenance work order or editing an existing Scheduled one.
 */
export const MaintenanceForm = ({
  isOpen,
  initialLog = null,
  onClose,
  onSuccess
}) => {
  const isEditMode = Boolean(initialLog?._id);
  const isNonScheduledLocked = isEditMode && initialLog?.status !== 'Scheduled';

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

  const isSubmittingRef = useRef(false);
  const firstInputRef = useRef(null);

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    setFormData(initialSnapshot);
    setFieldErrors({});
    setApiError(null);
    setShowDiscardConfirm(false);

    const controller = new AbortController();
    setVehiclesLoading(true);
    setVehiclesError(null);

    getVehicles(
      { limit: 100, sortBy: 'registrationNumber', sortOrder: 'asc' },
      { signal: controller.signal }
    )
      .then((res) => {
        // Exclude Retired vehicles from ordinary maintenance scheduling
        const schedulable = (res.vehicles || []).filter((v) => v.status !== 'Retired');
        setVehicles(schedulable);
      })
      .catch((err) => {
        if (err?.code === 'ERR_CANCELED' || controller.signal.aborted) {
          return;
        }
        setVehiclesError(err?.message || 'Unable to load fleet vehicles.');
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
  }, [isOpen, initialSnapshot]);

  const isDirty = useMemo(() => {
    return (
      formData.vehicle !== initialSnapshot.vehicle ||
      formData.maintenanceType !== initialSnapshot.maintenanceType ||
      formData.description !== initialSnapshot.description ||
      formData.startDate !== initialSnapshot.startDate ||
      formData.cost !== initialSnapshot.cost
    );
  }, [formData, initialSnapshot]);

  const selectedVehicle = useMemo(
    () => vehicles.find((v) => v._id === formData.vehicle) || null,
    [vehicles, formData.vehicle]
  );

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
    setFormData((prev) => ({ ...prev, [field]: value }));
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
    if (!formData.maintenanceType || !MAINTENANCE_TYPES.includes(formData.maintenanceType)) {
      errors.maintenanceType = 'Please select a valid maintenance type.';
    }

    const trimmedDesc = formData.description.trim();
    if (!trimmedDesc) {
      errors.description = 'Work order description is required.';
    } else if (trimmedDesc.length > 1000) {
      errors.description = 'Work order description cannot exceed 1000 characters.';
    }

    if (!formData.startDate) {
      errors.startDate = 'Scheduled start date is required.';
    }

    const parsedCost = Number(formData.cost);
    if (formData.cost.trim() === '' || !Number.isFinite(parsedCost) || parsedCost < 0) {
      errors.cost = 'Estimated cost must be a non-negative number.';
    }

    return errors;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (isSubmittingRef.current || isNonScheduledLocked) {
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
        maintenanceType: formData.maintenanceType,
        description: formData.description,
        startDate: formData.startDate,
        cost: formData.cost
      };

      const result = isEditMode
        ? await updateMaintenanceLog(initialLog._id, payload)
        : await createMaintenanceLog(payload);

      onSuccess(result);
    } catch (err) {
      setApiError(mapMaintenanceApiError(err));
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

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
        aria-labelledby="maintenance-form-title"
        className="w-full max-w-xl rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div>
            <div className="flex items-center gap-2.5">
              <h2 id="maintenance-form-title" className="text-base font-semibold text-white">
                {isEditMode ? 'Edit Scheduled Work Order' : 'Create Maintenance Work Order'}
              </h2>
              <StatusBadge
                status={isEditMode ? initialLog.status : 'Scheduled'}
                text={isEditMode ? initialLog.status : 'Scheduled'}
                size="xs"
              />
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {isEditMode
                ? 'Update scheduled service details. Vehicle status remains unchanged until started.'
                : 'Schedule a maintenance work order. Vehicles remain Available until maintenance is started.'}
            </p>
          </div>

          <button
            type="button"
            onClick={handleRequestClose}
            disabled={isSubmitting}
            aria-label="Close maintenance form"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} noValidate className="p-6 space-y-4 overflow-y-auto text-xs">
          {isNonScheduledLocked && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200"
            >
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                This work order has status <strong>{initialLog.status}</strong> and cannot be edited. Only Scheduled records can be modified.
              </span>
            </div>
          )}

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
            <label htmlFor="maint-vehicle" className="flex items-center gap-1.5 font-medium text-slate-300 mb-1.5">
              <Truck className="w-3.5 h-3.5 text-sky-400" />
              <span>Vehicle <span className="text-rose-400">*</span></span>
              {vehiclesLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />}
            </label>
            <select
              ref={firstInputRef}
              id="maint-vehicle"
              value={formData.vehicle}
              onChange={(e) => handleFieldChange('vehicle', e.target.value)}
              disabled={isSubmitting || isNonScheduledLocked || vehiclesLoading}
              className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border text-slate-100 focus:outline-none focus:ring-2 ${
                fieldErrors.vehicle
                  ? 'border-rose-500/60 focus:ring-rose-500/30'
                  : 'border-slate-800 focus:ring-sky-500/30 focus:border-sky-500'
              }`}
            >
              <option value="">
                {vehiclesLoading ? 'Loading fleet vehicles...' : 'Select a vehicle...'}
              </option>
              {vehicles.map((v) => (
                <option key={v._id} value={v._id}>
                  {v.registrationNumber} — {v.model} ({v.type}) · {v.status} · {typeof v.odometer === 'number' ? `${v.odometer.toLocaleString()} km` : '—'}
                </option>
              ))}
            </select>
            {vehiclesError && <p className="mt-1 text-[11px] text-rose-400">{vehiclesError}</p>}
            {fieldErrors.vehicle && <p className="mt-1 text-[11px] text-rose-400">{fieldErrors.vehicle}</p>}

            {selectedVehicle && selectedVehicle.status !== 'Available' && (
              <div className="mt-2 flex items-start gap-2 p-2.5 rounded-lg bg-sky-500/10 border border-sky-500/25 text-[11px] text-sky-200">
                <Info className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
                <span>
                  This vehicle is currently <strong>{selectedVehicle.status}</strong>. You can schedule this work order now, but maintenance cannot be started until the vehicle is Available.
                </span>
              </div>
            )}
          </div>

          {/* Maintenance Type & Scheduled Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="maint-type" className="block font-medium text-slate-300 mb-1.5">
                Maintenance Type <span className="text-rose-400">*</span>
              </label>
              <select
                id="maint-type"
                value={formData.maintenanceType}
                onChange={(e) => handleFieldChange('maintenanceType', e.target.value)}
                disabled={isSubmitting || isNonScheduledLocked}
                className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border text-slate-100 focus:outline-none focus:ring-2 ${
                  fieldErrors.maintenanceType
                    ? 'border-rose-500/60 focus:ring-rose-500/30'
                    : 'border-slate-800 focus:ring-sky-500/30 focus:border-sky-500'
                }`}
              >
                {MAINTENANCE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
              {fieldErrors.maintenanceType && (
                <p className="mt-1 text-[11px] text-rose-400">{fieldErrors.maintenanceType}</p>
              )}
            </div>

            <div>
              <label htmlFor="maint-start-date" className="block font-medium text-slate-300 mb-1.5">
                Scheduled Start Date <span className="text-rose-400">*</span>
              </label>
              <input
                id="maint-start-date"
                type="date"
                value={formData.startDate}
                onChange={(e) => handleFieldChange('startDate', e.target.value)}
                disabled={isSubmitting || isNonScheduledLocked}
                className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border text-slate-100 focus:outline-none focus:ring-2 ${
                  fieldErrors.startDate
                    ? 'border-rose-500/60 focus:ring-rose-500/30'
                    : 'border-slate-800 focus:ring-sky-500/30 focus:border-sky-500'
                }`}
              />
              {fieldErrors.startDate && (
                <p className="mt-1 text-[11px] text-rose-400">{fieldErrors.startDate}</p>
              )}
            </div>
          </div>

          {/* Estimated Cost */}
          <div>
            <label htmlFor="maint-cost" className="block font-medium text-slate-300 mb-1.5">
              Estimated Cost <span className="text-rose-400">*</span>
            </label>
            <input
              id="maint-cost"
              type="number"
              min="0"
              step="any"
              value={formData.cost}
              onChange={(e) => handleFieldChange('cost', e.target.value)}
              disabled={isSubmitting || isNonScheduledLocked}
              placeholder="e.g., 4500"
              className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border font-mono text-white placeholder-slate-500 focus:outline-none focus:ring-2 ${
                fieldErrors.cost
                  ? 'border-rose-500/60 focus:ring-rose-500/30'
                  : 'border-slate-800 focus:ring-sky-500/30 focus:border-sky-500'
              }`}
            />
            {fieldErrors.cost && <p className="mt-1 text-[11px] text-rose-400">{fieldErrors.cost}</p>}
          </div>

          {/* Description */}
          <div>
            <label htmlFor="maint-description" className="block font-medium text-slate-300 mb-1.5">
              Work Order Description <span className="text-rose-400">*</span>
            </label>
            <textarea
              id="maint-description"
              rows={3}
              maxLength={1000}
              value={formData.description}
              onChange={(e) => handleFieldChange('description', e.target.value)}
              disabled={isSubmitting || isNonScheduledLocked}
              placeholder="Describe the required inspection, parts, or servicing scope..."
              className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border text-white placeholder-slate-500 focus:outline-none focus:ring-2 ${
                fieldErrors.description
                  ? 'border-rose-500/60 focus:ring-rose-500/30'
                  : 'border-slate-800 focus:ring-sky-500/30 focus:border-sky-500'
              }`}
            />
            {fieldErrors.description && (
              <p className="mt-1 text-[11px] text-rose-400">{fieldErrors.description}</p>
            )}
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

          {/* Footer */}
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
              disabled={isSubmitting || isNonScheduledLocked}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl font-semibold bg-sky-600 hover:bg-sky-500 text-white shadow-md shadow-sky-600/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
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
                    : 'Schedule Work Order'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
