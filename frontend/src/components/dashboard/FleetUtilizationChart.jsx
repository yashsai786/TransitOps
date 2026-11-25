import { TrendingUp, RefreshCw, AlertCircle, Info } from 'lucide-react';

export const FleetUtilizationChart = ({
  data,
  loading = false,
  error = null,
  onRetry
}) => {
  const percentage = Math.min(100, Math.max(0, Number(data?.percentage ?? 0)));
  const numerator = data?.numerator ?? 0;
  const denominator = data?.denominator ?? 0;

  // Semi-circular arc gauge geometry
  const radius = 56;
  const arcLength = Math.PI * radius;
  const filledLength = (percentage / 100) * arcLength;

  return (
    <section
      aria-label="Current Fleet Utilization"
      className="rounded-xl bg-slate-900/80 border border-slate-800 p-5 flex flex-col justify-between space-y-4"
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-semibold text-white">Current Fleet Utilization</h3>
          </div>
          <span className="text-[10px] font-medium uppercase tracking-wider px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
            Current Snapshot
          </span>
        </div>
        <p className="text-[11px] text-slate-400 mt-0.5">
          On Trip vehicles divided by non-retired Active Fleet (%)
        </p>
      </div>

      {loading && !data && (
        <div className="h-44 rounded-lg bg-slate-950/60 border border-slate-800 animate-pulse" aria-busy="true" />
      )}

      {!loading && error && (
        <div className="rounded-lg bg-rose-500/10 border border-rose-500/25 p-4 flex items-center justify-between gap-3 text-xs text-rose-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{error.message || 'Unable to load fleet utilization.'}</span>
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
        <div className="space-y-4">
          <div className="flex flex-col items-center">
            <svg
              viewBox="0 0 140 84"
              className="w-44 h-26 overflow-visible"
              role="img"
              aria-label={`Current fleet utilization gauge: ${percentage}% (${numerator} of ${denominator} non-retired vehicles on trip)`}
            >
              <path
                d="M 14 70 A 56 56 0 0 1 126 70"
                fill="none"
                stroke="#1e293b"
                strokeWidth="12"
                strokeLinecap="round"
              />
              <path
                d="M 14 70 A 56 56 0 0 1 126 70"
                fill="none"
                stroke="#f59e0b"
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={`${filledLength} ${arcLength}`}
              />
              <text
                x="70"
                y="56"
                textAnchor="middle"
                className="fill-white font-mono text-2xl font-bold"
                style={{ fontSize: '22px' }}
              >
                {percentage}%
              </text>
              <text
                x="70"
                y="74"
                textAnchor="middle"
                className="fill-slate-400"
                style={{ fontSize: '9px' }}
              >
                {numerator.toLocaleString()} / {denominator.toLocaleString()} active
              </text>
            </svg>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-lg bg-slate-950/60 border border-slate-800 p-2.5">
              <span className="text-[11px] text-slate-400 block">On Trip Vehicles</span>
              <span className="text-base font-bold font-mono text-sky-400 mt-0.5 block">
                {numerator.toLocaleString()}
              </span>
            </div>
            <div className="rounded-lg bg-slate-950/60 border border-slate-800 p-2.5">
              <span className="text-[11px] text-slate-400 block">Non-Retired Fleet</span>
              <span className="text-base font-bold font-mono text-white mt-0.5 block">
                {denominator.toLocaleString()}
              </span>
            </div>
          </div>

          {data.historicalLimitationNote && (
            <div className="rounded-lg bg-slate-950/70 border border-slate-800 px-3 py-2 flex items-start gap-2 text-[11px] text-slate-400">
              <Info className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
              <span>{data.historicalLimitationNote}</span>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
