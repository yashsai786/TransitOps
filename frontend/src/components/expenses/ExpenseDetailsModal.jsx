import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  X,
  Receipt,
  Truck,
  Route as RouteIcon,
  Calendar,
  AlertCircle,
  Loader2,
  Wrench,
  ExternalLink
} from 'lucide-react';
import { getExpenseById } from '../../services/expenseService.js';
import { StatusBadge } from '../StatusBadge.jsx';
import { useAuth } from '../../hooks/useAuth.js';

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

const formatInr = (amount) => {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) {
    return 'Not Recorded';
  }
  return `₹${amount.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
};

/**
 * Read-only modal presenting persisted operational expense, vehicle, trip, and source ownership details.
 */
export const ExpenseDetailsModal = ({ isOpen, initialExpense, onClose }) => {
  const { hasAnyPermission } = useAuth();
  const canViewMaintenance = hasAnyPermission(['maintenance:read', 'maintenance:manage']);

  const [expense, setExpense] = useState(initialExpense || null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    setExpense(initialExpense || null);
    setError(null);

    if (!isOpen || !initialExpense?._id) {
      return undefined;
    }

    const controller = new AbortController();
    setLoading(true);

    getExpenseById(initialExpense._id, { signal: controller.signal })
      .then((fresh) => {
        if (fresh) {
          setExpense(fresh);
        }
      })
      .catch((err) => {
        if (err?.code === 'ERR_CANCELED' || controller.signal.aborted) {
          return;
        }
        setError(err?.message || 'Unable to refresh expense details from server.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [isOpen, initialExpense]);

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

  if (!isOpen || !expense) {
    return null;
  }

  const isSystemMaintenance = expense.sourceType === 'Maintenance';
  const sourceLabel =
    expense.sourceType === 'Maintenance'
      ? 'Maintenance (System-Generated)'
      : expense.sourceType === 'Manual'
        ? 'Manual Entry'
        : 'Legacy / Unspecified';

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
        aria-labelledby="expense-details-title"
        className="w-full max-w-2xl rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
      >
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <h2 id="expense-details-title" className="text-base font-semibold text-white">
                Operational Expense Details
              </h2>
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />}
            </div>
            <p className="text-[11px] font-mono text-slate-400">Record ID: {expense._id}</p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close expense details"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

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

          {/* Primary Expense Summary */}
          <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <Receipt className="w-3.5 h-3.5 text-sky-400" />
                <span>Expenditure Record</span>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full border text-[11px] font-medium ${
                  isSystemMaintenance
                    ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                    : expense.sourceType === 'Manual'
                      ? 'bg-sky-500/10 text-sky-300 border-sky-500/30'
                      : 'bg-slate-800 text-slate-300 border-slate-700'
                }`}
              >
                {sourceLabel}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <p className="text-slate-500 text-[11px]">Category</p>
                <p className="text-slate-100 font-semibold mt-0.5">{expense.category}</p>
              </div>
              <div>
                <p className="text-slate-500 text-[11px]">Amount (INR)</p>
                <p className="text-slate-100 font-mono font-semibold mt-0.5">
                  {formatInr(expense.amount)}
                </p>
              </div>
              <div>
                <p className="text-slate-500 text-[11px]">Expense Date</p>
                <p className="text-slate-100 mt-0.5">{formatDateOnly(expense.date)}</p>
              </div>
            </div>

            <div>
              <p className="text-slate-500 text-[11px]">Description</p>
              <p className="text-slate-200 mt-1 leading-relaxed">
                {expense.description || 'Not Recorded'}
              </p>
            </div>
          </div>

          {/* System Source Reference */}
          {isSystemMaintenance && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Wrench className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-amber-200">
                    Read-Only System-Generated Maintenance Expense
                  </p>
                  <p className="text-[11px] text-amber-200/80 mt-0.5">
                    {expense.sourceId
                      ? `Maintenance Reference ID: ${expense.sourceId}`
                      : 'Synchronized from Maintenance Management.'}
                  </p>
                </div>
              </div>
              {expense.sourceId && canViewMaintenance && (
                <Link
                  to="/maintenance"
                  onClick={onClose}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 border border-amber-500/40 text-[11px] font-medium shrink-0 self-start sm:self-auto"
                >
                  <span>View Maintenance</span>
                  <ExternalLink className="w-3 h-3" />
                </Link>
              )}
            </div>
          )}

          {/* Vehicle & Trip References */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-4 space-y-2">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <Truck className="w-3.5 h-3.5 text-sky-400" />
                <span>Assigned Vehicle</span>
              </div>
              {expense.vehicle ? (
                <div className="space-y-1">
                  <p className="font-mono font-semibold text-white">
                    {expense.vehicle.registrationNumber}
                  </p>
                  <p className="text-slate-300">
                    {expense.vehicle.model} ({expense.vehicle.type})
                  </p>
                </div>
              ) : (
                <p className="text-slate-400">Vehicle reference unavailable.</p>
              )}
            </div>

            <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-4 space-y-2">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <RouteIcon className="w-3.5 h-3.5 text-sky-400" />
                <span>Associated Trip</span>
              </div>
              {expense.trip ? (
                <div className="space-y-1.5">
                  <p className="text-slate-200">
                    {expense.trip.source} → {expense.trip.destination}
                  </p>
                  <StatusBadge status={expense.trip.status} text={expense.trip.status} size="xs" />
                </div>
              ) : (
                <p className="text-slate-400">Vehicle-level expense (no trip linked).</p>
              )}
            </div>
          </div>

          <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex items-start gap-2">
              <Calendar className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-slate-500 text-[11px]">Created At</p>
                <p className="text-slate-200 mt-0.5">{formatDateTime(expense.createdAt)}</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <Calendar className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-slate-500 text-[11px]">Last Updated</p>
                <p className="text-slate-200 mt-0.5">{formatDateTime(expense.updatedAt)}</p>
              </div>
            </div>
          </div>
        </div>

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
