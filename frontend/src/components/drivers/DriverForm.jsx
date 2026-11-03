import { useState, useEffect, useRef, useMemo } from 'react';
import { X, AlertCircle, Loader2, Save, Plus, AlertTriangle } from 'lucide-react';
import { createDriver, updateDriver } from '../../services/driverService.js';
import { StatusBadge } from '../StatusBadge.jsx';
import { useAuth } from '../../hooks/useAuth.js';

const ALLOWED_LICENSE_CATEGORIES = [
  'Commercial Heavy',
  'Commercial Medium',
  'Light Vehicle',
  'Hazmat',
  'Articulated'
];

const CONTACT_NUMBER_REGEX = /^[+]?[\d\s()-]{7,20}$/;
const ISO_DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

const toDateInputValue = (value) => {
  if (!value) {
    return '';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toISOString().slice(0, 10);
};

const isValidCalendarDate = (dateStr) => {
  const match = dateStr.trim().match(ISO_DATE_ONLY_REGEX);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() + 1 === month &&
    parsed.getUTCDate() === day
  );
};

const isDateInPast = (dateStr) => {
  if (!isValidCalendarDate(dateStr)) {
    return false;
  }
  const todayStr = new Date().toISOString().slice(0, 10);
  return dateStr.trim() < todayStr;
};

const getInitialFormState = (initialDriver) => ({
  name: initialDriver?.name || '',
  licenseNumber: initialDriver?.licenseNumber || '',
  licenseCategory: initialDriver?.licenseCategory || 'Commercial Heavy',
  licenseExpiryDate: toDateInputValue(initialDriver?.licenseExpiryDate),
  contactNumber: initialDriver?.contactNumber || '',
  safetyScore:
    initialDriver?.safetyScore !== undefined
      ? String(initialDriver.safetyScore)
      : '100'
});

const mapDriverApiError = (error) => {
  if (!error) {
    return null;
  }

  if (error.isNetworkError || error.status === 0 || error.status >= 500) {
    return 'Unable to reach the driver service right now. Your entered details have been preserved.';
  }

  if (error.code === 'DUPLICATE_LICENSE_NUMBER' || error.status === 409) {
    if (error.code === 'DRIVER_ON_TRIP') {
      return 'This driver is currently On Trip and cannot be edited until the trip finishes.';
    }
    return 'A driver with this licence number is already registered.';
  }

  if (error.status === 403) {
    return 'You do not have permission to register or edit drivers.';
  }

  if (error.status === 404) {
    return 'This driver record no longer exists.';
  }

  if (error.status === 400 && error.message) {
    return error.message;
  }

  return 'Unable to save driver details. Please verify your entries and try again.';
};

export const DriverForm = ({
  isOpen,
  initialDriver = null,
  onClose,
  onSuccess
}) => {
  const { hasPermission } = useAuth();
  const canManageDrivers = hasPermission('drivers:manage');

  const isEditMode = Boolean(initialDriver?._id);
  const initialSnapshot = useMemo(
    () => getInitialFormState(initialDriver),
    [initialDriver]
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

      requestAnimationFrame(() => {
        firstInputRef.current?.focus();
      });
    }
  }, [isOpen, initialSnapshot]);

  const isDirty = useMemo(() => {
    return (
      formData.name !== initialSnapshot.name ||
      formData.licenseNumber !== initialSnapshot.licenseNumber ||
      formData.licenseCategory !== initialSnapshot.licenseCategory ||
      formData.licenseExpiryDate !== initialSnapshot.licenseExpiryDate ||
      formData.contactNumber !== initialSnapshot.contactNumber ||
      formData.safetyScore !== initialSnapshot.safetyScore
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

  const isActiveTrip = isEditMode && initialDriver?.status === 'On Trip';
  const showExpiredWarning = isDateInPast(formData.licenseExpiryDate);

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

  const handleLicenseBlur = () => {
    setFormData((prev) => ({
      ...prev,
      licenseNumber: prev.licenseNumber.trim().toUpperCase()
    }));
  };

  const validateForm = () => {
    const errors = {};
    const trimmedName = formData.name.trim();
    const normalizedLicense = formData.licenseNumber.trim().toUpperCase();
    const trimmedCategory = formData.licenseCategory.trim();
    const trimmedExpiry = formData.licenseExpiryDate.trim();
    const trimmedContact = formData.contactNumber.trim();

    if (!trimmedName) {
      errors.name = 'Driver full name is required.';
    }

    if (!normalizedLicense) {
      errors.licenseNumber = 'Licence number is required.';
    }

    if (!ALLOWED_LICENSE_CATEGORIES.includes(trimmedCategory)) {
      errors.licenseCategory = 'Please select a valid licence category.';
    }

    if (!trimmedExpiry) {
      errors.licenseExpiryDate = 'Licence expiry date is required.';
    } else if (!isValidCalendarDate(trimmedExpiry)) {
      errors.licenseExpiryDate = 'Please enter a valid calendar expiry date.';
    }

    if (!trimmedContact) {
      errors.contactNumber = 'Contact number is required.';
    } else if (!CONTACT_NUMBER_REGEX.test(trimmedContact)) {
      errors.contactNumber = 'Contact number must be 7–20 valid phone digits/characters.';
    }

    if (canManageDrivers) {
      const scoreNum = Number(formData.safetyScore);
      if (
        formData.safetyScore === '' ||
        !Number.isFinite(scoreNum) ||
        scoreNum < 0 ||
        scoreNum > 100
      ) {
        errors.safetyScore = 'Safety score must be a number between 0 and 100.';
      }
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (isSubmittingRef.current || isSubmitting || isActiveTrip || !canManageDrivers) {
      return;
    }

    setApiError(null);
    setShowDiscardConfirm(false);

    if (!validateForm()) {
      return;
    }

    const payload = {
      name: formData.name.trim(),
      licenseNumber: formData.licenseNumber.trim().toUpperCase(),
      licenseCategory: formData.licenseCategory.trim(),
      licenseExpiryDate: formData.licenseExpiryDate.trim(),
      contactNumber: formData.contactNumber.trim()
    };

    if (canManageDrivers) {
      payload.safetyScore = Number(formData.safetyScore);
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);

    try {
      const result = isEditMode
        ? await updateDriver(initialDriver._id, payload)
        : await createDriver(payload);

      onSuccess?.(result);
    } catch (err) {
      const message = mapDriverApiError(err);
      setApiError(message);

      if (err?.code === 'DUPLICATE_LICENSE_NUMBER') {
        setFieldErrors((prev) => ({
          ...prev,
          licenseNumber: 'This licence number is already registered.'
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
        aria-labelledby="driver-form-title"
        className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden my-auto"
      >
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4 bg-slate-900/90">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <h2 id="driver-form-title" className="text-base font-semibold text-white">
                {isEditMode ? 'Edit Driver Profile' : 'Register New Driver'}
              </h2>
              {isEditMode && initialDriver?.status && (
                <StatusBadge status={initialDriver.status} text={initialDriver.status} size="xs" />
              )}
            </div>
            <p className="text-xs text-slate-400">
              {isEditMode
                ? 'Update driver credentials and contact details. Duty status is managed through dispatch and compliance controls.'
                : 'Add a licensed driver to the fleet directory. New drivers start in Available status.'}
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
                This driver is currently On Trip and cannot be edited until the active trip is completed or cancelled.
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
            {/* Full Name */}
            <div className="sm:col-span-2 space-y-1.5">
              <label htmlFor="df-name" className="block text-xs font-medium text-slate-300">
                Full Name <span className="text-rose-400">*</span>
              </label>
              <input
                ref={firstInputRef}
                id="df-name"
                name="name"
                type="text"
                required
                disabled={isSubmitting || isActiveTrip}
                value={formData.name}
                onChange={handleFieldChange('name')}
                aria-invalid={Boolean(fieldErrors.name)}
                aria-describedby={fieldErrors.name ? 'df-name-error' : undefined}
                placeholder="e.g., Rajesh Patel"
                className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 disabled:opacity-60 disabled:cursor-not-allowed ${
                  fieldErrors.name
                    ? 'border-rose-500/60 focus:border-rose-500 focus:ring-rose-500/25'
                    : 'border-slate-800 focus:border-sky-500 focus:ring-sky-500/25'
                }`}
              />
              {fieldErrors.name && (
                <p id="df-name-error" role="alert" className="text-xs text-rose-400">
                  {fieldErrors.name}
                </p>
              )}
            </div>

            {/* Licence Number */}
            <div className="space-y-1.5">
              <label htmlFor="df-license" className="block text-xs font-medium text-slate-300">
                Licence Number <span className="text-rose-400">*</span>
              </label>
              <input
                id="df-license"
                name="licenseNumber"
                type="text"
                required
                disabled={isSubmitting || isActiveTrip}
                value={formData.licenseNumber}
                onChange={handleFieldChange('licenseNumber')}
                onBlur={handleLicenseBlur}
                aria-invalid={Boolean(fieldErrors.licenseNumber)}
                aria-describedby={fieldErrors.licenseNumber ? 'df-license-error' : undefined}
                placeholder="e.g., GJ-01-20260012345"
                className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border text-sm font-mono uppercase text-white placeholder-slate-500 placeholder:normal-case placeholder:font-sans focus:outline-none focus:ring-2 disabled:opacity-60 disabled:cursor-not-allowed ${
                  fieldErrors.licenseNumber
                    ? 'border-rose-500/60 focus:border-rose-500 focus:ring-rose-500/25'
                    : 'border-slate-800 focus:border-sky-500 focus:ring-sky-500/25'
                }`}
              />
              {fieldErrors.licenseNumber && (
                <p id="df-license-error" role="alert" className="text-xs text-rose-400">
                  {fieldErrors.licenseNumber}
                </p>
              )}
            </div>

            {/* Licence Category */}
            <div className="space-y-1.5">
              <label htmlFor="df-category" className="block text-xs font-medium text-slate-300">
                Licence Category <span className="text-rose-400">*</span>
              </label>
              <select
                id="df-category"
                name="licenseCategory"
                required
                disabled={isSubmitting || isActiveTrip}
                value={formData.licenseCategory}
                onChange={handleFieldChange('licenseCategory')}
                aria-invalid={Boolean(fieldErrors.licenseCategory)}
                aria-describedby={fieldErrors.licenseCategory ? 'df-category-error' : undefined}
                className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border text-sm text-white focus:outline-none focus:ring-2 disabled:opacity-60 disabled:cursor-not-allowed ${
                  fieldErrors.licenseCategory
                    ? 'border-rose-500/60 focus:border-rose-500 focus:ring-rose-500/25'
                    : 'border-slate-800 focus:border-sky-500 focus:ring-sky-500/25'
                }`}
              >
                {ALLOWED_LICENSE_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
              {fieldErrors.licenseCategory && (
                <p id="df-category-error" role="alert" className="text-xs text-rose-400">
                  {fieldErrors.licenseCategory}
                </p>
              )}
            </div>

            {/* Licence Expiry Date */}
            <div className="space-y-1.5">
              <label htmlFor="df-expiry" className="block text-xs font-medium text-slate-300">
                Licence Expiry Date <span className="text-rose-400">*</span>
              </label>
              <input
                id="df-expiry"
                name="licenseExpiryDate"
                type="date"
                required
                disabled={isSubmitting || isActiveTrip}
                value={formData.licenseExpiryDate}
                onChange={handleFieldChange('licenseExpiryDate')}
                aria-invalid={Boolean(fieldErrors.licenseExpiryDate)}
                aria-describedby={fieldErrors.licenseExpiryDate ? 'df-expiry-error' : undefined}
                className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border text-sm text-white focus:outline-none focus:ring-2 disabled:opacity-60 disabled:cursor-not-allowed ${
                  fieldErrors.licenseExpiryDate
                    ? 'border-rose-500/60 focus:border-rose-500 focus:ring-rose-500/25'
                    : 'border-slate-800 focus:border-sky-500 focus:ring-sky-500/25'
                }`}
              />
              {fieldErrors.licenseExpiryDate && (
                <p id="df-expiry-error" role="alert" className="text-xs text-rose-400">
                  {fieldErrors.licenseExpiryDate}
                </p>
              )}
              {!fieldErrors.licenseExpiryDate && showExpiredWarning && (
                <p role="status" className="text-[11px] text-amber-400 flex items-start gap-1.5 pt-0.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    Warning: This licence is expired and will block trip dispatch until renewed.
                  </span>
                </p>
              )}
            </div>

            {/* Contact Number */}
            <div className="space-y-1.5">
              <label htmlFor="df-contact" className="block text-xs font-medium text-slate-300">
                Contact Number <span className="text-rose-400">*</span>
              </label>
              <input
                id="df-contact"
                name="contactNumber"
                type="tel"
                required
                disabled={isSubmitting || isActiveTrip}
                value={formData.contactNumber}
                onChange={handleFieldChange('contactNumber')}
                aria-invalid={Boolean(fieldErrors.contactNumber)}
                aria-describedby={fieldErrors.contactNumber ? 'df-contact-error' : undefined}
                placeholder="e.g., +91 98765 43210"
                className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border text-sm font-mono text-white placeholder-slate-500 placeholder:font-sans focus:outline-none focus:ring-2 disabled:opacity-60 disabled:cursor-not-allowed ${
                  fieldErrors.contactNumber
                    ? 'border-rose-500/60 focus:border-rose-500 focus:ring-rose-500/25'
                    : 'border-slate-800 focus:border-sky-500 focus:ring-sky-500/25'
                }`}
              />
              {fieldErrors.contactNumber && (
                <p id="df-contact-error" role="alert" className="text-xs text-rose-400">
                  {fieldErrors.contactNumber}
                </p>
              )}
            </div>

            {/* Safety Score (Editable only by drivers:manage) */}
            {canManageDrivers && (
              <div className="sm:col-span-2 space-y-1.5">
                <label htmlFor="df-safety" className="block text-xs font-medium text-slate-300">
                  Safety Score (0–100)
                </label>
                <input
                  id="df-safety"
                  name="safetyScore"
                  type="number"
                  min="0"
                  max="100"
                  step="1"
                  disabled={isSubmitting || isActiveTrip}
                  value={formData.safetyScore}
                  onChange={handleFieldChange('safetyScore')}
                  aria-invalid={Boolean(fieldErrors.safetyScore)}
                  aria-describedby={fieldErrors.safetyScore ? 'df-safety-error' : undefined}
                  className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border text-sm font-mono text-white focus:outline-none focus:ring-2 disabled:opacity-60 disabled:cursor-not-allowed ${
                    fieldErrors.safetyScore
                      ? 'border-rose-500/60 focus:border-rose-500 focus:ring-rose-500/25'
                      : 'border-slate-800 focus:border-sky-500 focus:ring-sky-500/25'
                  }`}
                />
                {fieldErrors.safetyScore && (
                  <p id="df-safety-error" role="alert" className="text-xs text-rose-400">
                    {fieldErrors.safetyScore}
                  </p>
                )}
              </div>
            )}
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
                  <span>Register Driver</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
