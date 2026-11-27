import { PieChart, RefreshCw, AlertCircle } from 'lucide-react';

const CATEGORY_COLORS = {
  Fuel: { hex: '#f59e0b', dot: 'bg-amber-500' },
  Maintenance: { hex: '#6366f1', dot: 'bg-indigo-500' },
  Toll: { hex: '#0ea5e9', dot: 'bg-sky-500' },
  Insurance: { hex: '#10b981', dot: 'bg-emerald-500' },
  Permit: { hex: '#14b8a6', dot: 'bg-teal-500' },
  Parking: { hex: '#8b5cf6', dot: 'bg-violet-500' },
  Fine: { hex: '#f43f5e', dot: 'bg-rose-500' },
  Other: { hex: '#64748b', dot: 'bg-slate-500' }
};

const formatInr = (val) =>
  `₹${(val ?? 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;

export const ExpenseBreakdownChart = ({
  categories = [],
  totalOperatingCost = 0,
  loading = false,
  error = null,
  onRetry
}) => {
  const radius = 54;
  const circumference = 2 * Math.PI * radius;

  let offset = 0;
  const segments = categories.map((item) => {
    const amount = item.amount || 0;
    const fraction = totalOperatingCost > 0 ? amount / totalOperatingCost : 0;
    const len = fraction * circumference;
    const dashArray = `${len} ${circumference - len}`;
    const dashOffset = -offset;
    offset += len;
    return {
      ...item,
      percentage: totalOperatingCost > 0 ? Math.round((amount / totalOperatingCost) * 100) : 0,
      dashArray,
      dashOffset,
      style: CATEGORY_COLORS[item.category] || CATEGORY_COLORS.Other
    };
  });

  return (
    <section
      aria-label="Operational Expenditure Breakdown"
      className="rounded-xl bg-slate-900/80 border border-slate-800 p-5 flex flex-col justify-between space-y-4"
    >
      <div>
        <div className="flex items-center gap-2">
          <PieChart className="w-4 h-4 text-amber-400" />
          <h3 className="text-sm font-semibold text-white">Expenditure Breakdown by Category</h3>
        </div>
        <p className="text-[11px] text-slate-400 mt-0.5">
          Verified FuelLog + non-overlapping Expense totals (INR)
        </p>
      </div>

      {loading && categories.length === 0 && (
        <div className="h-52 rounded-lg bg-slate-950/60 border border-slate-800 animate-pulse" aria-busy="true" />
      )}

      {!loading && error && (
        <div className="rounded-lg bg-rose-500/10 border border-rose-500/25 p-4 flex items-center justify-between gap-3 text-xs text-rose-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{error.message || 'Unable to load expenditure breakdown.'}</span>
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

      {!error && categories.length > 0 && (
        <div className="flex flex-col sm:flex-row items-center gap-5">
          <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
            <svg
              viewBox="0 0 140 140"
              className="w-full h-full -rotate-90"
              role="img"
              aria-label={`Operational expenditure donut chart totaling ${formatInr(totalOperatingCost)}`}
            >
              <circle
                cx="70"
                cy="70"
                r={radius}
                fill="transparent"
                stroke="#1e293b"
                strokeWidth="16"
              />
              {totalOperatingCost > 0 &&
                segments.map(
                  (seg) =>
                    seg.amount > 0 && (
                      <circle
                        key={seg.category}
                        cx="70"
                        cy="70"
                        r={radius}
                        fill="transparent"
                        stroke={seg.style.hex}
                        strokeWidth="16"
                        strokeDasharray={seg.dashArray}
                        strokeDashoffset={seg.dashOffset}
                      />
                    )
                )}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-2">
              <span className="text-xs font-bold font-mono text-white truncate max-w-full">
                ₹{Math.round(totalOperatingCost).toLocaleString('en-IN')}
              </span>
              <span className="text-[9px] uppercase tracking-wider text-slate-400">
                Total INR
              </span>
            </div>
          </div>

          <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
            {segments.map((seg) => (
              <div
                key={seg.category}
                className="flex items-center justify-between gap-2 rounded-lg bg-slate-950/60 border border-slate-800/80 px-2.5 py-1.5"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${seg.style.dot}`} aria-hidden="true" />
                  <span className="text-slate-200 truncate">{seg.category}</span>
                </div>
                <span className="font-mono text-[11px] text-white font-medium shrink-0">
                  {formatInr(seg.amount)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
