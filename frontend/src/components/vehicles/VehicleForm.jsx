import { useState, useEffect, useRef, useMemo } from 'react';
import { X, AlertCircle, Loader2, Save, Plus, AlertTriangle } from 'lucide-react';
import { createVehicle, updateVehicle } from '../../services/vehicleService.js';
import { StatusBadge } from '../StatusBadge.jsx';

const ALLOWED_VEHICLE_TYPES = [
  'Truck',
  'Van',
  'Bus',
  'Trailer',
  'Semi-Trailer',
  'Tanker',
  'Pickup'
];

const getInitialFormState = (initialVehicle) => ({
  registrationNumber: initialVehicle?.registrationNumber || '',
  model: initialVehicle?.model || '',
  type: initialVehicle?.type || 'Truck',
  maxLoadCapacity:
    initialVehicle?.maxLoadCapacity !== undefined
      ? String(initialVehicle.maxLoadCapacity)
      : '',
  odometer:
    initialVehicle?.odometer !== undefined
      ? String(initialVehicle.odometer)
      : '0',
  acquisitionCost:
    initialVehicle?.acquisitionCost !== undefined
      ? String(initialVehicle.acquisitionCost)
      : ''
});

const mapVehicleApiError = (error) => {
  if (!error) {
    return null;
  }

  if (error.isNetworkError || error.status === 0 || error.status >= 500) {
    return 'Unable to reach the vehicle service right now. Your entered values have been preserved.';
  }

  if (error.code === 'DUPLICATE_REGISTRATION_NUMBER' || error.status === 409) {
    return 'A vehicle with this registration number already exists.';
  }

  if (error.status === 403) {
    return 'You do not have permission to create or update vehicles.';
  }

  if (error.status === 404) {
    return 'This vehicle record no longer exists.';
  }

  if (error.status === 400 && error.message) {
    return error.message;
  }

  return 'Unable to save vehicle details. Please check your input and try again.';
};

export const VehicleForm = ({
  isOpen,
  initialVehicle = null,
  onClose,
  onSuccess
}) => {
  const isEditMode = Boolean(initialVehicle?._id);
  const initialSnapshot = useMemo(
    () => getInitialFormState(initialVehicle),
    [initialVehicle]
  );

  const [formData, setFormData] = useState(initialSnapshot);
  const [fieldErrors, setFieldErrors] = useState({});
  const [apiError, setApiError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  const isSubmittingRef = useRef(false);
  const firstInputRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      setFormData(initialSnapshot);
      setFieldErrors({});
      setApiError(null);
      setShowDiscardConfirm(false);
      isSubmittingRef.current = false;

      // Focus registration number input when dialog opens
      requestAnimationFrame(() => {
        firstInputRef.current?.focus();
      });
    }
  }, [isOpen, initialSnapshot]);

  const isDirty = useMemo(() => {
    return (
      formData.registrationNumber !== initialSnapshot.registrationNumber ||
      formData.model !== initialSnapshot.model ||
      formData.type !== initialSnapshot.type ||
      formData.maxLoadCapacity !== initialSnapshot.maxLoadCapacity ||
      formData.odometer !== initialSnapshot.odometer ||
      formData.acquisitionCost !== initialSnapshot.acquisitionCost
    );
  }, [formData, initialSnapshot]);

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isSubmittingRef.current) {
        if (isDirty) {
          setShowDiscardConfirm(true);
        } else {
          onClose();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isDirty, onClose]);

  if (!isOpen) {
    return null;
  }

  const isActiveTrip = isEditMode && initialVehicle?.status === 'On Trip';

  const handleRequestClose = () => {
    if (isSubmitting) {
      return;
    }
    if (isDirty) {
      setShowDiscardConfirm(true);
    } else {
      onClose();
    }
  };

  const handleFieldChange = (field) => (event) => {
    const value = event.target.value;
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
    }
    if (apiError) {
      setApiError(null);
    }
    if (showDiscardConfirm) {
      setShowDiscardConfirm(false);
    }
  };

  const handleRegistrationBlur = () => {
    setFormData((prev) => ({
      ...prev,
      registrationNumber: prev.registrationNumber.trim().toUpperCase()
    }));
  };

  const validateForm = () => {
    const errors = {};
    const normalizedReg = formData.registrationNumber.trim().toUpperCase();
    const trimmedModel = formData.model.trim();
    const trimmedType = formData.type.trim();

    if (!normalizedReg) {
      errors.registrationNumber = 'Registration number is required.';
    }

    if (!trimmedModel) {
      errors.model = 'Vehicle model is required.';
    }

    if (!ALLOWED_VEHICLE_TYPES.includes(trimmedType)) {
      errors.type = 'Please select a valid vehicle type.';
    }

    const capacityNum = Number(formData.maxLoadCapacity);
    if (
      formData.maxLoadCapacity === '' ||
      !Number.isFinite(capacityNum) ||
      capacityNum <= 0
    ) {
      errors.maxLoadCapacity = 'Maximum load capacity must be a positive number.';
    }

    const rawOdometer = formData.odometer === '' ? (isEditMode ? NaN : 0) : Number(formData.odometer);
    if (!Number.isFinite(rawOdometer) || rawOdometer < 0) {
      errors.odometer = 'Odometer reading must be a non-negative number.';
    } else if (
      isEditMode &&
      typeof initialVehicle?.odometer === 'number' &&
      rawOdometer < initialVehicle.odometer
    ) {
      errors.odometer = `Odometer cannot be lower than current reading (${initialVehicle.odometer.toLocaleString()} km).`;
    }

    const costNum = Number(formData.acquisitionCost);
    if (
      formData.acquisitionCost === '' ||
      !Number.isFinite(costNum) ||
      costNum < 0
    ) {
      errors.acquisitionCost = 'Acquisition cost must be a non-negative number.';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (isSubmittingRef.current || isSubmitting || isActiveTrip) {
      return;
    }

    setApiError(null);
    setShowDiscardConfirm(false);

    if (!validateForm()) {
      return;
    }

    const payload = {
      registrationNumber: formData.registrationNumber.trim().toUpperCase(),
      model: formData.model.trim(),
      type: formData.type.trim(),
      maxLoadCapacity: Number(formData.maxLoadCapacity),
      odometer: formData.odometer === '' ? 0 : Number(formData.odometer),
      acquisitionCost: Number(formData.acquisitionCost)
    };

    isSubmittingRef.current = true;
    setIsSubmitting(true);

    try {
      const result = isEditMode
        ? await updateVehicle(initialVehicle._id, payload)
        : await createVehicle(payload);

      onSuccess?.(result);
    } catch (err) {
      const message = mapVehicleApiError(err);
      setApiError(message);

      if (err?.code === 'DUPLICATE_REGISTRATION_NUMBER' || err?.status === 409) {
        setFieldErrors((prev) => ({
          ...prev,
          registrationNumber: 'This registration number is already registered.'
        }));
      } else if (err?.code === 'INVALID_ODOMETER') {
        setFieldErrors((prev) => ({
          ...prev,
          odometer: message
        }));
      }
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          handleRequestClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="vehicle-form-title"
        className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden my-auto"
      >
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4 bg-slate-900/90">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <h2 id="vehicle-form-title" className="text-base font-semibold text-white">
                {isEditMode ? 'Edit Vehicle Details' : 'Register New Vehicle'}
              </h2>
              {isEditMode && initialVehicle?.status && (
                <StatusBadge status={initialVehicle.status} text={initialVehicle.status} size="xs" />
              )}
            </div>
            <p className="text-xs text-slate-400">
              {isEditMode
                ? 'Update editable fleet specifications. Operational status is managed through dispatch and maintenance workflows.'
                : 'Add a commercial asset to the fleet registry. New vehicles default to Available status.'}
            </p>
          </div>

          <button
            type="button"
            onClick={handleRequestClose}
            disabled={isSubmitting}
            aria-label="Close dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} noValidate className="p-6 space-y-5">
          {isActiveTrip && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs"
            >
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                This vehicle is currently On Trip and cannot be edited until the active trip is completed or cancelled.
              </span>
            </div>
          )}

          {apiError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs leading-relaxed"
            >
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{apiError}</span>
            </div>
          )}

          {showDiscardConfirm && (
            <div
              role="alert"
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs"
            >
              <span>Discard your unsaved changes?</span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowDiscardConfirm(false)}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium"
                >
                  Keep Editing
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-medium"
                >
                  Discard
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Registration Number */}
            <div className="space-y-1.5">
              <label htmlFor="vf-registration" className="block text-xs font-medium text-slate-300">
                Registration Number <span className="text-rose-400">*</span>
              </label>
              <input
                ref={firstInputRef}
                id="vf-registration"
                name="registrationNumber"
                type="text"
                required
                disabled={isSubmitting || isActiveTrip}
                value={formData.registrationNumber}
                onChange={handleFieldChange('registrationNumber')}
                onBlur={handleRegistrationBlur}
                aria-invalid={Boolean(fieldErrors.registrationNumber)}
                aria-describedby={fieldErrors.registrationNumber ? 'vf-registration-error' : undefined}
                placeholder="e.g., GJ-01-TR-4021"
                className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border text-sm font-mono uppercase text-white placeholder-slate-500 placeholder:normal-case placeholder:font-sans focus:outline-none focus:ring-2 disabled:opacity-60 disabled:cursor-not-allowed ${
                  fieldErrors.registrationNumber
                    ? 'border-rose-500/60 focus:border-rose-500 focus:ring-rose-500/25'
                    : 'border-slate-800 focus:border-sky-500 focus:ring-sky-500/25'
                }`}
              />
              {fieldErrors.registrationNumber && (
                <p id="vf-registration-error" role="alert" className="text-xs text-rose-400">
                  {fieldErrors.registrationNumber}
                </p>
              )}
            </div>

            {/* Vehicle Type */}
            <div className="space-y-1.5">
              <label htmlFor="vf-type" className="block text-xs font-medium text-slate-300">
                Vehicle Type <span className="text-rose-400">*</span>
              </label>
              <select
                id="vf-type"
                name="type"
                required
                disabled={isSubmitting || isActiveTrip}
                value={formData.type}
                onChange={handleFieldChange('type')}
                aria-invalid={Boolean(fieldErrors.type)}
                aria-describedby={fieldErrors.type ? 'vf-type-error' : undefined}
                className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border text-sm text-white focus:outline-none focus:ring-2 disabled:opacity-60 disabled:cursor-not-allowed ${
                  fieldErrors.type
                    ? 'border-rose-500/60 focus:border-rose-500 focus:ring-rose-500/25'
                    : 'border-slate-800 focus:border-sky-500 focus:ring-sky-500/25'
                }`}
              >
                {ALLOWED_VEHICLE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
              {fieldErrors.type && (
                <p id="vf-type-error" role="alert" className="text-xs text-rose-400">
                  {fieldErrors.type}
                </p>
              )}
            </div>

            {/* Vehicle Model */}
            <div className="sm:col-span-2 space-y-1.5">
              <label htmlFor="vf-model" className="block text-xs font-medium text-slate-300">
                Vehicle Model <span className="text-rose-400">*</span>
              </label>
              <input
                id="vf-model"
                name="model"
                type="text"
                required
                disabled={isSubmitting || isActiveTrip}
                value={formData.model}
                onChange={handleFieldChange('model')}
                aria-invalid={Boolean(fieldErrors.model)}
                aria-describedby={fieldErrors.model ? 'vf-model-error' : undefined}
                placeholder="e.g., Tata Prima 5530.S"
                className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 disabled:opacity-60 disabled:cursor-not-allowed ${
                  fieldErrors.model
                    ? 'border-rose-500/60 focus:border-rose-500 focus:ring-rose-500/25'
                    : 'border-slate-800 focus:border-sky-500 focus:ring-sky-500/25'
                }`}
              />
              {fieldErrors.model && (
                <p id="vf-model-error" role="alert" className="text-xs text-rose-400">
                  {fieldErrors.model}
                </p>
              )}
            </div>

            {/* Max Load Capacity */}
            <div className="space-y-1.5">
              <label htmlFor="vf-capacity" className="block text-xs font-medium text-slate-300">
                Max Load Capacity (kg) <span className="text-rose-400">*</span>
              </label>
              <input
                id="vf-capacity"
                name="maxLoadCapacity"
                type="number"
                step="any"
                min="0.01"
                required
                disabled={isSubmitting || isActiveTrip}
                value={formData.maxLoadCapacity}
                onChange={handleFieldChange('maxLoadCapacity')}
                aria-invalid={Boolean(fieldErrors.maxLoadCapacity)}
                aria-describedby={fieldErrors.maxLoadCapacity ? 'vf-capacity-error' : undefined}
                placeholder="e.g., 12000"
                className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border text-sm font-mono text-white placeholder-slate-500 placeholder:font-sans focus:outline-none focus:ring-2 disabled:opacity-60 disabled:cursor-not-allowed ${
                  fieldErrors.maxLoadCapacity
                    ? 'border-rose-500/60 focus:border-rose-500 focus:ring-rose-500/25'
                    : 'border-slate-800 focus:border-sky-500 focus:ring-sky-500/25'
                }`}
              />
              {fieldErrors.maxLoadCapacity && (
                <p id="vf-capacity-error" role="alert" className="text-xs text-rose-400">
                  {fieldErrors.maxLoadCapacity}
                </p>
              )}
            </div>

            {/* Current Odometer */}
            <div className="space-y-1.5">
              <label htmlFor="vf-odometer" className="block text-xs font-medium text-slate-300">
                Current Odometer (km)
              </label>
              <input
                id="vf-odometer"
                name="odometer"
                type="number"
                step="any"
                min={isEditMode && typeof initialVehicle?.odometer === 'number' ? initialVehicle.odometer : 0}
                disabled={isSubmitting || isActiveTrip}
                value={formData.odometer}
                onChange={handleFieldChange('odometer')}
                aria-invalid={Boolean(fieldErrors.odometer)}
                aria-describedby={fieldErrors.odometer ? 'vf-odometer-error' : undefined}
                placeholder="0"
                className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border text-sm font-mono text-white placeholder-slate-500 placeholder:font-sans focus:outline-none focus:ring-2 disabled:opacity-60 disabled:cursor-not-allowed ${
                  fieldErrors.odometer
                    ? 'border-rose-500/60 focus:border-rose-500 focus:ring-rose-500/25'
                    : 'border-slate-800 focus:border-sky-500 focus:ring-sky-500/25'
                }`}
              />
              {fieldErrors.odometer && (
                <p id="vf-odometer-error" role="alert" className="text-xs text-rose-400">
                  {fieldErrors.odometer}
                </p>
              )}
            </div>

            {/* Acquisition Cost */}
            <div className="sm:col-span-2 space-y-1.5">
              <label htmlFor="vf-cost" className="block text-xs font-medium text-slate-300">
                Acquisition Cost <span className="text-rose-400">*</span>
              </label>
              <input
                id="vf-cost"
                name="acquisitionCost"
                type="number"
                step="any"
                min="0"
                required
                disabled={isSubmitting || isActiveTrip}
                value={formData.acquisitionCost}
                onChange={handleFieldChange('acquisitionCost')}
                aria-invalid={Boolean(fieldErrors.acquisitionCost)}
                aria-describedby={fieldErrors.acquisitionCost ? 'vf-cost-error' : undefined}
                placeholder="e.g., 2850000"
                className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border text-sm font-mono text-white placeholder-slate-500 placeholder:font-sans focus:outline-none focus:ring-2 disabled:opacity-60 disabled:cursor-not-allowed ${
                  fieldErrors.acquisitionCost
                    ? 'border-rose-500/60 focus:border-rose-500 focus:ring-rose-500/25'
                    : 'border-slate-800 focus:border-sky-500 focus:ring-sky-500/25'
                }`}
              />
              {fieldErrors.acquisitionCost && (
                <p id="vf-cost-error" role="alert" className="text-xs text-rose-400">
                  {fieldErrors.acquisitionCost}
                </p>
              )}
            </div>
          </div>

          {/* Modal Actions */}
          <div className="pt-4 border-t border-slate-800 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={handleRequestClose}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors disabled:opacity-50"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={isSubmitting || isActiveTrip}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white shadow-md shadow-sky-600/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{isEditMode ? 'Saving Changes...' : 'Registering...'}</span>
                </>
              ) : isEditMode ? (
                <>
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Changes</span>
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" />
                  <span>Register Vehicle</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
