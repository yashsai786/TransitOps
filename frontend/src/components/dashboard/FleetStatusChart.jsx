import { Link } from 'react-router-dom';
import { Truck, ArrowUpRight, RefreshCw, AlertCircle } from 'lucide-react';

const STATUS_STYLE = {
  Available: {
    color: '#10b981',
    dot: 'bg-emerald-500',
    badge: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/25'
  },
  'On Trip': {
    color: '#0ea5e9',
    dot: 'bg-sky-500',
    badge: 'text-sky-300 bg-sky-500/10 border-sky-500/25'
  },
  'In Shop': {
    color: '#f59e0b',
    dot: 'bg-amber-500',
    badge: 'text-amber-300 bg-amber-500/10 border-amber-500/25'
  },
  Retired: {
    color: '#64748b',
    dot: 'bg-slate-500',
    badge: 'text-slate-300 bg-slate-700/30 border-slate-600/40'
  }
};

export const FleetStatusChart = ({
  data,
  loading = false,
  error = null,
  onRetry,
  canViewVehicles = false
}) => {
  const distribution = Array.isArray(data?.distribution) ? data.distribution : [];
  const totalVehicles = data?.totalVehicles ?? 0;

  const radius = 54;
  const circumference = 2 * Math.PI * radius;

  // Build SVG stroke-dasharray segments while keeping zero-count categories visible in legend
  let accumulatedLength = 0;
  const segments = distribution.map((item) => {
    const fraction = totalVehicles > 0 ? item.count / totalVehicles : 0;
    const segmentLength = fraction * circumference;
    const dashArray = `${segmentLength} ${circumference - segmentLength}`;
    const dashOffset = -accumulatedLength;
    accumulatedLength += segmentLength;
    return {
      ...item,
      percentage: totalVehicles > 0 ? Math.round((item.count / totalVehicles) * 100) : 0,
      dashArray,
      dashOffset,
      style: STATUS_STYLE[item.status] || STATUS_STYLE.Retired
    };
  });

  return (
    <section
      aria-label="Current Fleet Status Distribution"
      className="rounded-xl bg-slate-900/80 border border-slate-800 p-5 flex flex-col justify-between space-y-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Truck className="w-4 h-4 text-sky-400" />
            <h3 className="text-sm font-semibold text-white">Current Fleet Status Distribution</h3>
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Live snapshot across all 4 vehicle lifecycle states (vehicles)
          </p>
        </div>
        {canViewVehicles && (
          <Link
            to="/vehicles"
            className="text-xs text-sky-400 hover:text-sky-300 inline-flex items-center gap-1 shrink-0"
          >
            <span>Fleet</span>
            <ArrowUpRight className="w-3 h-3" />
          </Link>
        )}
      </div>

      {loading && !data && (
        <div className="h-44 rounded-lg bg-slate-950/60 border border-slate-800 animate-pulse" aria-busy="true" />
      )}

      {!loading && error && (
        <div className="rounded-lg bg-rose-500/10 border border-rose-500/25 p-4 flex items-center justify-between gap-3 text-xs text-rose-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{error.message || 'Unable to load fleet status chart.'}</span>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-100 font-medium shrink-0"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      {!error && data && (
        <div className="flex flex-col sm:flex-row items-center gap-6">
          <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
            <svg
              viewBox="0 0 140 140"
              className="w-full h-full -rotate-90"
              role="img"
              aria-label={`Fleet status donut chart showing ${totalVehicles} total vehicles`}
            >
              <circle
                cx="70"
                cy="70"
                r={radius}
                fill="transparent"
                stroke="#1e293b"
                strokeWidth="16"
              />
              {totalVehicles > 0 &&
                segments.map(
                  (seg) =>
                    seg.count > 0 && (
                      <circle
                        key={seg.status}
                        cx="70"
                        cy="70"
                        r={radius}
                        fill="transparent"
                        stroke={seg.style.color}
                        strokeWidth="16"
                        strokeDasharray={seg.dashArray}
                        strokeDashoffset={seg.dashOffset}
                      />
                    )
                )}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
              <span className="text-xl font-bold font-mono text-white">
                {totalVehicles.toLocaleString()}
              </span>
              <span className="text-[10px] uppercase tracking-wider text-slate-400">
                Vehicles
              </span>
            </div>
          </div>

          <div className="w-full space-y-2">
            {segments.map((seg) => (
              <div
                key={seg.status}
                className="flex items-center justify-between gap-2 rounded-lg bg-slate-950/60 border border-slate-800/80 px-3 py-1.5 text-xs"
              >
                <div className="flex items-center gap-2">
                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${seg.style.dot}`} aria-hidden="true" />
                  <span className="text-slate-200 font-medium">{seg.status}</span>
                </div>
                <div className="flex items-center gap-2 font-mono">
                  <span className="text-white font-semibold">{seg.count.toLocaleString()}</span>
                  <span className="text-[11px] text-slate-400 w-10 text-right">
                    {seg.percentage}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {!loading && !error && data && totalVehicles === 0 && (
        <p className="text-[11px] text-slate-400">
          No vehicles match the selected filter criteria. All status categories show 0 vehicles.
        </p>
      )}
    </section>
  );
};
