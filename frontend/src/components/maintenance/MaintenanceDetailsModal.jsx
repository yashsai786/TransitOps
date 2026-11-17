import { useEffect, useState } from 'react';
import {
  X,
  Wrench,
  Truck,
  Calendar,
  AlertCircle,
  Loader2
} from 'lucide-react';
import { getMaintenanceLogById } from '../../services/maintenanceService.js';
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

const formatDateOnly = (value) => {
  if (!value) {
    return 'Not Recorded';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return 'Not Recorded';
  }
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
};

const getCostLabel = (status) => {
  if (status === 'Completed') {
    return 'Final Recorded Cost';
  }
  if (status === 'Cancelled') {
    return 'Incurred Cost';
  }
  return 'Estimated Cost';
};

/**
 * Read-only modal presenting persisted MongoDB maintenance work order and vehicle details.
 */
export const MaintenanceDetailsModal = ({ isOpen, initialLog, onClose }) => {
  const [log, setLog] = useState(initialLog || null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    setLog(initialLog || null);
    setError(null);

    if (!isOpen || !initialLog?._id) {
      return undefined;
    }

    const controller = new AbortController();
    setLoading(true);

    getMaintenanceLogById(initialLog._id, { signal: controller.signal })
      .then((freshLog) => {
        if (freshLog) {
          setLog(freshLog);
        }
      })
      .catch((err) => {
        if (err?.code === 'ERR_CANCELED' || controller.signal.aborted) {
          return;
        }
        setError(err?.message || 'Unable to refresh maintenance details from server.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [isOpen, initialLog]);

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

  if (!isOpen || !log) {
    return null;
  }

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
        aria-labelledby="maintenance-details-title"
        className="w-full max-w-2xl rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <h2 id="maintenance-details-title" className="text-base font-semibold text-white">
                Maintenance Work Order Details
              </h2>
              <StatusBadge status={log.status} text={log.status} size="xs" />
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />}
            </div>
            <p className="text-[11px] font-mono text-slate-400">
              Record ID: {log._id}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close maintenance details"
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

          {/* Work Order Summary */}
          <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-4 space-y-3">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Wrench className="w-3.5 h-3.5 text-sky-400" />
              <span>Service Specification</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <p className="text-slate-500 text-[11px]">Maintenance Type</p>
                <p className="text-slate-100 font-medium mt-0.5">{log.maintenanceType || '—'}</p>
              </div>
              <div>
                <p className="text-slate-500 text-[11px]">{getCostLabel(log.status)}</p>
                <p className="text-slate-100 font-mono font-semibold mt-0.5">
                  {typeof log.cost === 'number' && Number.isFinite(log.cost)
                    ? log.cost.toLocaleString()
                    : 'Not Recorded'}
                </p>
              </div>
            </div>
            <div>
              <p className="text-slate-500 text-[11px]">Description</p>
              <p className="text-slate-200 mt-1 leading-relaxed">
                {log.description || 'Not Recorded'}
              </p>
            </div>
          </div>

          {/* Vehicle Information */}
          <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Truck className="w-3.5 h-3.5 text-sky-400" />
              <span>Assigned Vehicle</span>
            </div>
            {log.vehicle ? (
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Registration</dt>
                  <dd className="font-mono font-semibold text-white">
                    {log.vehicle.registrationNumber}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Model / Type</dt>
                  <dd className="text-slate-200 text-right">
                    {log.vehicle.model} ({log.vehicle.type})
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Odometer</dt>
                  <dd className="font-mono text-slate-200">
                    {typeof log.vehicle.odometer === 'number' && Number.isFinite(log.vehicle.odometer)
                      ? `${log.vehicle.odometer.toLocaleString()} km`
                      : 'Not Recorded'}
                  </dd>
                </div>
                <div className="flex justify-between gap-2 items-center">
                  <dt className="text-slate-500">Vehicle Status</dt>
                  <dd>
                    <StatusBadge status={log.vehicle.status} text={log.vehicle.status} size="xs" />
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="text-slate-400">Vehicle reference unavailable.</p>
            )}
          </div>

          {/* Lifecycle Timeline */}
          <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-4 space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Service Timeline
            </p>
            <ol className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <li className="rounded-lg bg-slate-900/70 border border-slate-800 p-3">
                <p className="text-[11px] font-semibold text-slate-200">1. Scheduled Date</p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {formatDateOnly(log.startDate)}
                </p>
              </li>

              <li
                className={`rounded-lg border p-3 ${
                  log.startedAt
                    ? 'bg-amber-500/10 border-amber-500/30'
                    : 'bg-slate-900/40 border-slate-800/70'
                }`}
              >
                <p className={`text-[11px] font-semibold ${log.startedAt ? 'text-amber-300' : 'text-slate-500'}`}>
                  2. Work Started
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {formatDateTime(log.startedAt)}
                </p>
              </li>

              <li
                className={`rounded-lg border p-3 ${
                  log.completionDate
                    ? 'bg-emerald-500/10 border-emerald-500/30'
                    : log.cancelledAt
                      ? 'bg-rose-500/10 border-rose-500/30'
                      : 'bg-slate-900/40 border-slate-800/70'
                }`}
              >
                <p
                  className={`text-[11px] font-semibold ${
                    log.completionDate
                      ? 'text-emerald-300'
                      : log.cancelledAt
                        ? 'text-rose-300'
                        : 'text-slate-500'
                  }`}
                >
                  {log.cancelledAt ? '3. Cancelled' : '3. Completed'}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {log.completionDate
                    ? formatDateTime(log.completionDate)
                    : log.cancelledAt
                      ? formatDateTime(log.cancelledAt)
                      : 'Not Recorded'}
                </p>
              </li>
            </ol>

            {log.status === 'Cancelled' && (
              <div className="rounded-lg bg-rose-500/10 border border-rose-500/25 p-3 text-rose-200">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-rose-300 block mb-0.5">
                  Cancellation Reason
                </span>
                <span>{log.cancellationReason || 'Not Recorded'}</span>
              </div>
            )}
          </div>

          {/* Record Metadata */}
          <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex items-start gap-2">
              <Calendar className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-slate-500 text-[11px]">Created At</p>
                <p className="text-slate-200 mt-0.5">{formatDateTime(log.createdAt)}</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <Calendar className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-slate-500 text-[11px]">Last Updated</p>
                <p className="text-slate-200 mt-0.5">{formatDateTime(log.updatedAt)}</p>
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
