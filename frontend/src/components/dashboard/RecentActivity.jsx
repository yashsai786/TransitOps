import { Link } from 'react-router-dom';
import {
  Activity,
  Truck,
  Users,
  Navigation,
  Wrench,
  Fuel,
  Receipt,
  RefreshCw,
  AlertCircle,
  ArrowUpRight
} from 'lucide-react';
import { StatusBadge } from '../StatusBadge.jsx';

const ENTITY_CONFIG = {
  vehicle: { icon: Truck, path: '/vehicles', label: 'Vehicles' },
  driver: { icon: Users, path: '/drivers', label: 'Drivers' },
  trip: { icon: Navigation, path: '/dispatches', label: 'Dispatches' },
  maintenance: { icon: Wrench, path: '/maintenance', label: 'Maintenance' },
  fuel: { icon: Fuel, path: '/fuel', label: 'Fuel' },
  expense: { icon: Receipt, path: '/expenses', label: 'Expenses' }
};

const formatTimestamp = (value) => {
  if (!value) {
    return '—';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '—';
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
 * Reusable component rendering recent operational activity derived from stored record timestamps.
 */
export const RecentActivity = ({
  activities = [],
  loading = false,
  error = null,
  onRetry,
  authorizedPaths = {}
}) => {
  return (
    <section
      aria-label="Recent operational activity"
      className="rounded-xl bg-slate-900/80 border border-slate-800 overflow-hidden flex flex-col"
    >
      <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-sky-400" />
          <div>
            <h2 className="text-sm font-semibold text-white">Recent Operational Activity</h2>
            <p className="text-[11px] text-slate-400">
              Latest recorded fleet, dispatch, maintenance, and financial events
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onRetry}
          disabled={loading}
          aria-label="Refresh recent activity"
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-sky-400' : ''}`} />
        </button>
      </div>

      {loading && (
        <div className="p-4 space-y-2.5" aria-busy="true">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="h-12 rounded-lg bg-slate-800/50 animate-pulse" />
          ))}
        </div>
      )}

      {!loading && error && (
        <div className="p-6 flex flex-col items-center justify-center text-center gap-2.5 text-xs">
          <AlertCircle className="w-5 h-5 text-rose-400" />
          <p className="text-slate-300">
            {error.message || 'Unable to load recent operational activity.'}
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {!loading && !error && activities.length === 0 && (
        <div className="p-8 text-center text-xs text-slate-400">
          No recent operational activity recorded across your authorized modules.
        </div>
      )}

      {!loading && !error && activities.length > 0 && (
        <ul className="divide-y divide-slate-800/70 max-h-96 overflow-y-auto">
          {activities.map((item) => {
            const config = ENTITY_CONFIG[item.entityType] || {
              icon: Activity,
              path: null,
              label: null
            };
            const Icon = config.icon;
            const canNavigate = Boolean(config.path && authorizedPaths[item.entityType]);

            return (
              <li
                key={item.id}
                className="px-4 sm:px-5 py-3.5 hover:bg-slate-800/30 transition-colors flex items-start justify-between gap-3 text-xs"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-slate-800/90 border border-slate-700 flex items-center justify-center text-sky-400 shrink-0 mt-0.5">
                    <Icon className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-100">{item.title}</span>
                      {item.status && (
                        <StatusBadge status={item.status} text={item.status} size="xs" />
                      )}
                    </div>
                    <p className="text-[11px] text-slate-300 truncate">{item.description}</p>
                    <p className="text-[10px] text-slate-500 font-mono">
                      {formatTimestamp(item.timestamp)}
                    </p>
                  </div>
                </div>

                {canNavigate && (
                  <Link
                    to={config.path}
                    aria-label={`Open ${config.label}`}
                    className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300 shrink-0 mt-0.5"
                  >
                    <span>{config.label}</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
