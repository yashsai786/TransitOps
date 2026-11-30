import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  AlertOctagon,
  Info,
  CheckCircle2,
  RefreshCw,
  AlertCircle,
  ArrowUpRight
} from 'lucide-react';

const SEVERITY_STYLE = {
  Critical: {
    icon: AlertOctagon,
    badge: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
    row: 'border-rose-500/25 bg-rose-500/5'
  },
  Warning: {
    icon: AlertTriangle,
    badge: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
    row: 'border-amber-500/25 bg-amber-500/5'
  },
  Information: {
    icon: Info,
    badge: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
    row: 'border-slate-800 bg-slate-950/50'
  }
};

const formatDateOnly = (value) => {
  if (!value) {
    return null;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
};

/**
 * Reusable component displaying prioritized actionable operational alerts.
 * Uses text labels, icons, and colors for severity; omits nonfunctional dismiss controls.
 */
export const OperationalAlerts = ({
  alerts = [],
  countsBySeverity = { critical: 0, warning: 0, information: 0 },
  loading = false,
  error = null,
  onRetry,
  authorizedPaths = {}
}) => {
  return (
    <section
      aria-label="Operational alerts"
      className="rounded-xl bg-slate-900/80 border border-slate-800 overflow-hidden flex flex-col"
    >
      <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400" />
            <h2 className="text-sm font-semibold text-white">Operational Alerts</h2>
          </div>
          {!loading && !error && (
            <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono">
              <span className="text-rose-300">{countsBySeverity.critical || 0} Critical</span>
              <span className="text-slate-600">·</span>
              <span className="text-amber-300">{countsBySeverity.warning || 0} Warning</span>
              <span className="text-slate-600">·</span>
              <span className="text-sky-300">{countsBySeverity.information || 0} Info</span>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onRetry}
          disabled={loading}
          aria-label="Refresh operational alerts"
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-sky-400' : ''}`} />
        </button>
      </div>

      {loading && (
        <div className="p-4 space-y-2.5" aria-busy="true">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="h-14 rounded-lg bg-slate-800/50 animate-pulse" />
          ))}
        </div>
      )}

      {!loading && error && (
        <div className="p-6 flex flex-col items-center justify-center text-center gap-2.5 text-xs">
          <AlertCircle className="w-5 h-5 text-rose-400" />
          <p className="text-slate-300">
            {error.message || 'Unable to evaluate operational alerts.'}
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

      {!loading && !error && alerts.length === 0 && (
        <div className="p-8 flex flex-col items-center justify-center text-center gap-2 text-xs">
          <CheckCircle2 className="w-5 h-5 text-emerald-400" />
          <p className="font-medium text-slate-200">No Active Operational Alerts</p>
          <p className="text-[11px] text-slate-400 max-w-xs">
            No licence compliance issues, overdue scheduled maintenance, or resource conflicts detected.
          </p>
        </div>
      )}

      {!loading && !error && alerts.length > 0 && (
        <div className="p-4 space-y-2.5 max-h-96 overflow-y-auto">
          {alerts.map((alert) => {
            const style = SEVERITY_STYLE[alert.severity] || SEVERITY_STYLE.Information;
            const Icon = style.icon;
            const formattedDate = formatDateOnly(alert.relevantDate);
            const canNavigate = Boolean(
              alert.suggestedAction?.path && authorizedPaths[alert.entityType]
            );

            return (
              <div
                key={alert.id}
                className={`rounded-xl border p-3.5 space-y-1.5 text-xs ${style.row}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold shrink-0 ${style.badge}`}
                    >
                      <Icon className="w-3 h-3" />
                      <span>{alert.severity}</span>
                    </span>
                    <span className="font-semibold text-white truncate">{alert.title}</span>
                  </div>

                  {canNavigate && (
                    <Link
                      to={alert.suggestedAction.path}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-400 hover:text-sky-300 shrink-0"
                    >
                      <span>{alert.suggestedAction.label}</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </Link>
                  )}
                </div>

                <p className="text-[11px] text-slate-300 leading-relaxed">
                  {alert.description}
                </p>

                {formattedDate && (
                  <p className="text-[10px] font-mono text-slate-400">
                    Relevant date: {formattedDate}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
