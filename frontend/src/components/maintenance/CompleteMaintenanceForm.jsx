import { useState, useEffect, useRef } from 'react';
import {
  X,
  AlertCircle,
  Loader2,
  CheckCircle2,
  Truck,
  Info
} from 'lucide-react';
import { completeMaintenance } from '../../services/maintenanceService.js';
import { StatusBadge } from '../StatusBadge.jsx';

const formatDateTime = (value) => {
  if (!value) {
    return 'Not Recorded';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return 'Not Recorded';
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
 * Reusable modal form for completing an In Progress maintenance work order
 * and safely releasing the vehicle from In Shop back to Available.
 */
export const CompleteMaintenanceForm = ({
  isOpen,
  maintenanceLog,
  onClose,
  onSuccess,
  onConflictRefresh
}) => {
  const [finalCost, setFinalCost] = useState('');
  const [description, setDescription] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [apiError, setApiError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isSubmittingRef = useRef(false);
  const costInputRef = useRef(null);

  useEffect(() => {
    if (!isOpen || !maintenanceLog) {
      return;
    }

    setFinalCost(
      typeof maintenanceLog.cost === 'number' && Number.isFinite(maintenanceLog.cost)
        ? String(maintenanceLog.cost)
        : ''
    );
    setDescription(maintenanceLog.description || '');
    setFieldErrors({});
    setApiError(null);

    requestAnimationFrame(() => {
      costInputRef.current?.focus();
    });
  }, [isOpen, maintenanceLog]);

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

  if (!isOpen || !maintenanceLog) {
    return null;
  }

  const validate = () => {
    const errors = {};
    const parsedCost = Number(finalCost);

    if (finalCost.trim() === '' || !Number.isFinite(parsedCost) || parsedCost < 0) {
      errors.cost = 'Final maintenance cost must be a valid non-negative number.';
    }

    const trimmedDesc = description.trim();
    if (!trimmedDesc) {
      errors.description = 'Work order description cannot be empty.';
    } else if (trimmedDesc.length > 1000) {
      errors.description = 'Work order description cannot exceed 1000 characters.';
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
      const result = await completeMaintenance(maintenanceLog._id, {
        cost: Number(finalCost),
        description
      });
      onSuccess(result);
    } catch (err) {
      if (err?.status === 409 || err?.status === 404) {
        onConflictRefresh?.();
      }
      setApiError(
        err?.message || 'Unable to complete maintenance work order. Please review vehicle state.'
      );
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
        aria-labelledby="complete-maintenance-title"
        className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
      >
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5">
            <h2 id="complete-maintenance-title" className="text-base font-semibold text-white">
              Complete Maintenance Work Order
            </h2>
            <StatusBadge status={maintenanceLog.status} text={maintenanceLog.status} size="xs" />
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close complete maintenance form"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-6 space-y-4 overflow-y-auto text-xs">
          {apiError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200"
            >
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{apiError}</span>
            </div>
          )}

          {/* Context Summary */}
          <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-white">
                <Truck className="w-3.5 h-3.5 text-sky-400" />
                <span>
                  {maintenanceLog.vehicle
                    ? `${maintenanceLog.vehicle.registrationNumber} — ${maintenanceLog.vehicle.model}`
                    : 'Assigned Vehicle'}
                </span>
              </div>
              {maintenanceLog.vehicle?.status && (
                <StatusBadge
                  status={maintenanceLog.vehicle.status}
                  text={maintenanceLog.vehicle.status}
                  size="xs"
                />
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1 text-[11px]">
              <div>
                <span className="text-slate-500 block">Maintenance Type</span>
                <span className="text-slate-200 font-medium">{maintenanceLog.maintenanceType}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Actual Start Time</span>
                <span className="text-slate-200">
                  {formatDateTime(maintenanceLog.startedAt || maintenanceLog.startDate)}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Previous Estimated Cost</span>
                <span className="font-mono text-slate-200">
                  {typeof maintenanceLog.cost === 'number'
                    ? maintenanceLog.cost.toLocaleString()
                    : '—'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Completion Timestamp</span>
                <span className="text-slate-400">Recorded automatically on save</span>
              </div>
            </div>
          </div>

          {/* Final Cost */}
          <div>
            <label htmlFor="complete-maint-cost" className="block font-medium text-slate-300 mb-1.5">
              Actual Final Maintenance Cost <span className="text-rose-400">*</span>
            </label>
            <input
              ref={costInputRef}
              id="complete-maint-cost"
              type="number"
              min="0"
              step="any"
              value={finalCost}
              onChange={(e) => {
                setFinalCost(e.target.value);
                if (fieldErrors.cost) {
                  setFieldErrors((prev) => ({ ...prev, cost: undefined }));
                }
              }}
              disabled={isSubmitting}
              placeholder="Enter final incurred cost..."
              className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border font-mono text-white placeholder-slate-500 focus:outline-none focus:ring-2 ${
                fieldErrors.cost
                  ? 'border-rose-500/60 focus:ring-rose-500/30'
                  : 'border-slate-800 focus:ring-emerald-500/30 focus:border-emerald-500'
              }`}
            />
            {fieldErrors.cost && <p className="mt-1 text-[11px] text-rose-400">{fieldErrors.cost}</p>}
          </div>

          {/* Description */}
          <div>
            <label htmlFor="complete-maint-desc" className="block font-medium text-slate-300 mb-1.5">
              Completion Work Summary <span className="text-rose-400">*</span>
            </label>
            <textarea
              id="complete-maint-desc"
              rows={3}
              maxLength={1000}
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                if (fieldErrors.description) {
                  setFieldErrors((prev) => ({ ...prev, description: undefined }));
                }
              }}
              disabled={isSubmitting}
              className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border text-white placeholder-slate-500 focus:outline-none focus:ring-2 ${
                fieldErrors.description
                  ? 'border-rose-500/60 focus:ring-rose-500/30'
                  : 'border-slate-800 focus:ring-emerald-500/30 focus:border-emerald-500'
              }`}
            />
            {fieldErrors.description && (
              <p className="mt-1 text-[11px] text-rose-400">{fieldErrors.description}</p>
            )}
          </div>

          <div className="flex items-start gap-2 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-emerald-200">
            <Info className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
            <span>
              Completing this work order will release the vehicle from <strong>In Shop</strong> back to <strong>Available</strong> when safe. If the final cost is greater than 0, a linked read-only Maintenance expense will be automatically recorded in Operational Expenses (0 cost skips expense creation).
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
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-600/20 transition-colors disabled:opacity-50"
            >
              {isSubmitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>{isSubmitting ? 'Completing...' : 'Complete & Release Vehicle'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
