import { useState } from 'react';
import { TrendingUp, RefreshCw, AlertCircle } from 'lucide-react';

const BASE_SERIES = [
  { key: 'fuelExpenditure', label: 'Fuel', color: '#f59e0b', dot: 'bg-amber-500' },
  { key: 'maintenanceExpenditure', label: 'Maintenance', color: '#6366f1', dot: 'bg-indigo-500' },
  { key: 'otherExpenditure', label: 'Other Expenses', color: '#0ea5e9', dot: 'bg-sky-500' }
];

const REVENUE_SERIES = {
  key: 'revenue',
  label: 'Actual Revenue',
  color: '#10b981',
  dot: 'bg-emerald-500'
};

export const FinancialTrendChart = ({
  trends,
  canViewFinance = false,
  loading = false,
  error = null,
  onRetry
}) => {
  const [visible, setVisible] = useState({
    fuelExpenditure: true,
    maintenanceExpenditure: true,
    otherExpenditure: true,
    revenue: true
  });

  const buckets = Array.isArray(trends?.buckets) ? trends.buckets : [];
  const hasAnyRevenue =
    canViewFinance &&
    buckets.some((b) => b.revenue !== null && b.revenue !== undefined && b.revenueCoverageComplete);

  const seriesList = hasAnyRevenue ? [...BASE_SERIES, REVENUE_SERIES] : BASE_SERIES;
  const activeKeys = seriesList.filter((s) => visible[s.key]).map((s) => s.key);

  const toggleSeries = (key) => {
    setVisible((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (!Object.values(next).some(Boolean)) return prev;
      return next;
    });
  };

  const svgWidth = 760;
  const svgHeight = 230;
  const padLeft = 56;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 30;
  const plotWidth = svgWidth - padLeft - padRight;
  const plotHeight = svgHeight - padTop - padBottom;

  const maxVal = buckets.reduce((max, b) => {
    let m = max;
    for (const k of activeKeys) {
      const val = b[k];
      if (typeof val === 'number' && Number.isFinite(val) && val > m) {
        m = val;
      }
    }
    return m;
  }, 0);

  const yMax = Math.max(100, Math.ceil(maxVal / 100) * 100);
  const yTicks = [0, Math.round(yMax / 2), yMax];

  const getX = (idx) => {
    if (buckets.length <= 1) return padLeft + plotWidth / 2;
    return padLeft + (idx / (buckets.length - 1)) * plotWidth;
  };
  const getY = (val) => padTop + plotHeight - (val / yMax) * plotHeight;
  const labelStep = buckets.length > 10 ? Math.ceil(buckets.length / 8) : 1;

  // Build contiguous polyline runs so null/unknown revenue gaps are NEVER connected as zero
  const buildContiguousRuns = (key) => {
    const runs = [];
    let current = [];
    buckets.forEach((b, idx) => {
      const val = b[key];
      const isKnown =
        typeof val === 'number' &&
        Number.isFinite(val) &&
        (key !== 'revenue' || b.revenueCoverageComplete);

      if (isKnown) {
        current.push({ idx, val, period: b.period });
      } else if (current.length > 0) {
        runs.push(current);
        current = [];
      }
    });
    if (current.length > 0) runs.push(current);
    return runs;
  };

  return (
    <section
      aria-label="Financial Expenditure and Revenue Trend"
      className="rounded-xl bg-slate-900/80 border border-slate-800 p-5 space-y-4"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-semibold text-white">Historical Financial Trend (INR)</h3>
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">
            {trends?.granularity === 'day' ? 'Daily' : 'Monthly'} buckets ({trends?.timezone || 'UTC'}). Unknown revenue periods are omitted rather than zero-filled.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Toggle financial trend series">
          {seriesList.map((s) => {
            const active = visible[s.key];
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => toggleSeries(s.key)}
                aria-pressed={active}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                  active
                    ? 'bg-slate-950 border-slate-700 text-slate-200'
                    : 'bg-slate-950/40 border-slate-800/60 text-slate-500'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${s.dot}`} aria-hidden="true" />
                <span>{s.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {loading && buckets.length === 0 && (
        <div className="h-56 rounded-lg bg-slate-950/60 border border-slate-800 animate-pulse" aria-busy="true" />
      )}

      {!loading && error && (
        <div className="rounded-lg bg-rose-500/10 border border-rose-500/25 p-4 flex items-center justify-between gap-3 text-xs text-rose-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{error.message || 'Unable to load financial trend data.'}</span>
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

      {!error && !loading && buckets.length === 0 && (
        <div className="h-40 rounded-lg bg-slate-950/50 border border-slate-800 flex items-center justify-center text-xs text-slate-400">
          No recorded fuel, expense, or revenue transactions in the selected period.
        </div>
      )}

      {!error && buckets.length > 0 && (
        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className="w-full min-w-[560px] h-56"
            role="img"
            aria-label={`Financial trend chart across ${buckets.length} period buckets`}
          >
            {yTicks.map((tick) => {
              const y = getY(tick);
              return (
                <g key={tick}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={svgWidth - padRight}
                    y2={y}
                    stroke="#1e293b"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={padLeft - 6}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-slate-500 font-mono"
                    style={{ fontSize: '9px' }}
                  >
                    ₹{tick.toLocaleString('en-IN')}
                  </text>
                </g>
              );
            })}

            {buckets.map((b, idx) => {
              if (idx % labelStep !== 0 && idx !== buckets.length - 1) return null;
              return (
                <text
                  key={b.period}
                  x={getX(idx)}
                  y={svgHeight - 8}
                  textAnchor="middle"
                  className="fill-slate-500 font-mono"
                  style={{ fontSize: '10px' }}
                >
                  {b.period}
                </text>
              );
            })}

            {seriesList
              .filter((s) => visible[s.key])
              .map((s) => {
                const runs = buildContiguousRuns(s.key);
                return (
                  <g key={s.key}>
                    {runs.map((run, rIdx) => (
                      <g key={`${s.key}-run-${rIdx}`}>
                        {run.length > 1 && (
                          <polyline
                            fill="none"
                            stroke={s.color}
                            strokeWidth="2"
                            strokeLinejoin="round"
                            strokeLinecap="round"
                            points={run.map((pt) => `${getX(pt.idx)},${getY(pt.val)}`).join(' ')}
                          />
                        )}
                        {run.map((pt) => (
                          <circle
                            key={`${s.key}-${pt.period}`}
                            cx={getX(pt.idx)}
                            cy={getY(pt.val)}
                            r="3.5"
                            fill={s.color}
                          >
                            <title>{`${pt.period} — ${s.label}: ₹${pt.val.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`}</title>
                          </circle>
                        ))}
                      </g>
                    ))}
                  </g>
                );
              })}
          </svg>
        </div>
      )}
    </section>
  );
};
