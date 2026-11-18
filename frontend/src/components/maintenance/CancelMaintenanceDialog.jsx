import { useState, useEffect, useRef } from 'react';
import { X, AlertCircle, Loader2, Ban, AlertTriangle } from 'lucide-react';
import { cancelMaintenance } from '../../services/maintenanceService.js';
import { StatusBadge } from '../StatusBadge.jsx';

/**
 * Reusable cancellation dialog supporting Scheduled and In Progress maintenance orders.
 * - Scheduled: requires cancellationReason; vehicle status stays unchanged.
 * - In Progress: requires cancellationReason, optional incurred cost, and explicit safe-return confirmation.
 */
export const CancelMaintenanceDialog = ({
  isOpen,
  maintenanceLog,
  onClose,
  onSuccess,
  onConflictRefresh
}) => {
  const [cancellationReason, setCancellationReason] = useState('');
  const [incurredCost, setIncurredCost] = useState('');
  const [confirmSafeToReturn, setConfirmSafeToReturn] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [apiError, setApiError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isSubmittingRef = useRef(false);
  const reasonInputRef = useRef(null);

  const isInProgress = maintenanceLog?.status === 'In Progress';

  useEffect(() => {
    if (!isOpen || !maintenanceLog) {
      return;
    }

    setCancellationReason('');
    setIncurredCost(
      isInProgress &&
        typeof maintenanceLog.cost === 'number' &&
        Number.isFinite(maintenanceLog.cost)
        ? String(maintenanceLog.cost)
        : ''
    );
    setConfirmSafeToReturn(false);
    setFieldErrors({});
    setApiError(null);

    requestAnimationFrame(() => {
      reasonInputRef.current?.focus();
    });
  }, [isOpen, maintenanceLog, isInProgress]);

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
    const trimmedReason = cancellationReason.trim();

    if (!trimmedReason) {
      errors.cancellationReason = 'Cancellation reason is required.';
    } else if (trimmedReason.length < 3) {
      errors.cancellationReason = 'Cancellation reason must be at least 3 characters.';
    } else if (trimmedReason.length > 500) {
      errors.cancellationReason = 'Cancellation reason cannot exceed 500 characters.';
    }

    if (isInProgress) {
      if (incurredCost.trim() !== '') {
        const parsedCost = Number(incurredCost);
        if (!Number.isFinite(parsedCost) || parsedCost < 0) {
          errors.cost = 'Incurred cost must be a valid non-negative number.';
        }
      }
      if (!confirmSafeToReturn) {
        errors.confirmSafeToReturn =
          'Explicit confirmation is required before releasing an In Shop vehicle back to service.';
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
        cancellationReason
      };
      if (isInProgress) {
        if (incurredCost.trim() !== '') {
          payload.cost = Number(incurredCost);
        }
        payload.confirmSafeToReturn = confirmSafeToReturn;
      }

      const result = await cancelMaintenance(maintenanceLog._id, payload);
      onSuccess(result);
    } catch (err) {
      if (err?.status === 409 || err?.status === 404) {
        onConflictRefresh?.();
      }
      setApiError(
        err?.message || 'Unable to cancel maintenance work order. Please check current status.'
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
        aria-labelledby="cancel-maintenance-title"
        className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
      >
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5">
            <h2 id="cancel-maintenance-title" className="text-base font-semibold text-white">
              Cancel Maintenance Work Order
            </h2>
            <StatusBadge status={maintenanceLog.status} text={maintenanceLog.status} size="xs" />
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close cancel maintenance dialog"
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

          <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-3.5 space-y-1">
            <p className="font-semibold text-white">
              {maintenanceLog.maintenanceType} ·{' '}
              <span className="font-mono">
                {maintenanceLog.vehicle?.registrationNumber || 'Vehicle'}
              </span>
            </p>
            <p className="text-[11px] text-slate-400">
              {isInProgress
                ? 'This work order is currently In Progress. Cancelling will release the vehicle from In Shop only after confirming it is safe to return to service.'
                : 'Cancelling this Scheduled work order preserves historical records and leaves the vehicle status unchanged.'}
            </p>
          </div>

          <div>
            <label htmlFor="cancel-maint-reason" className="block font-medium text-slate-300 mb-1.5">
              Cancellation Reason <span className="text-rose-400">*</span>
            </label>
            <textarea
              ref={reasonInputRef}
              id="cancel-maint-reason"
              rows={3}
              maxLength={500}
              value={cancellationReason}
              onChange={(e) => {
                setCancellationReason(e.target.value);
                if (fieldErrors.cancellationReason) {
                  setFieldErrors((prev) => ({ ...prev, cancellationReason: undefined }));
                }
              }}
              disabled={isSubmitting}
              placeholder="Provide a clear reason for cancelling this work order..."
              className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border text-white placeholder-slate-500 focus:outline-none focus:ring-2 ${
                fieldErrors.cancellationReason
                  ? 'border-rose-500/60 focus:ring-rose-500/30'
                  : 'border-slate-800 focus:ring-rose-500/30 focus:border-rose-500'
              }`}
            />
            {fieldErrors.cancellationReason && (
              <p className="mt-1 text-[11px] text-rose-400">{fieldErrors.cancellationReason}</p>
            )}
          </div>

          {isInProgress && (
            <>
              <div>
                <label htmlFor="cancel-maint-cost" className="block font-medium text-slate-300 mb-1.5">
                  Actual Incurred Cost <span className="text-slate-500">(optional)</span>
                </label>
                <input
                  id="cancel-maint-cost"
                  type="number"
                  min="0"
                  step="any"
                  value={incurredCost}
                  onChange={(e) => {
                    setIncurredCost(e.target.value);
                    if (fieldErrors.cost) {
                      setFieldErrors((prev) => ({ ...prev, cost: undefined }));
                    }
                  }}
                  disabled={isSubmitting}
                  placeholder="0"
                  className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border font-mono text-white placeholder-slate-500 focus:outline-none focus:ring-2 ${
                    fieldErrors.cost
                      ? 'border-rose-500/60 focus:ring-rose-500/30'
                      : 'border-slate-800 focus:ring-rose-500/30 focus:border-rose-500'
                  }`}
                />
                {fieldErrors.cost && (
                  <p className="mt-1 text-[11px] text-rose-400">{fieldErrors.cost}</p>
                )}
              </div>

              <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3.5 space-y-2">
                <div className="flex items-start gap-2 text-amber-200 text-[11px]">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    If the vehicle is still unsafe or undergoing repairs, do <strong>not</strong> cancel this work order—keep it active until resolved.
                  </span>
                </div>
                <label className="flex items-start gap-2.5 cursor-pointer text-slate-100">
                  <input
                    type="checkbox"
                    checked={confirmSafeToReturn}
                    onChange={(e) => {
                      setConfirmSafeToReturn(e.target.checked);
                      if (fieldErrors.confirmSafeToReturn) {
                        setFieldErrors((prev) => ({ ...prev, confirmSafeToReturn: undefined }));
                      }
                    }}
                    disabled={isSubmitting}
                    className="mt-0.5 rounded border-slate-600 bg-slate-900 text-sky-500 focus:ring-sky-500"
                  />
                  <span>
                    I confirm the assigned vehicle has been inspected and is safe to return to service (<strong>Available</strong>).
                  </span>
                </label>
                {fieldErrors.confirmSafeToReturn && (
                  <p className="text-[11px] text-rose-400">{fieldErrors.confirmSafeToReturn}</p>
                )}
              </div>
            </>
          )}

          <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors disabled:opacity-50"
            >
              Keep Work Order
            </button>

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl font-semibold bg-rose-600 hover:bg-rose-500 text-white shadow-md shadow-rose-600/20 transition-colors disabled:opacity-50"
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
