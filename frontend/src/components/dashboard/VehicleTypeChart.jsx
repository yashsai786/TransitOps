import { BarChart3, RefreshCw, AlertCircle } from 'lucide-react';

export const VehicleTypeChart = ({
  data,
  loading = false,
  error = null,
  onRetry
}) => {
  const series = Array.isArray(data?.series) ? data.series : [];
  const maxTotal = series.reduce((max, item) => Math.max(max, item.total || 0), 0);
  const grandTotal = series.reduce((sum, item) => sum + (item.total || 0), 0);

  return (
    <section
      aria-label="Vehicle Type Distribution"
      className="rounded-xl bg-slate-900/80 border border-slate-800 p-5 flex flex-col justify-between space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-indigo-400" />
            <h3 className="text-sm font-semibold text-white">Vehicle Type Distribution</h3>
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Current vehicle counts by type distinguishing active and retired units
          </p>
        </div>

        <div className="flex items-center gap-3 text-[11px] text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-sky-500" aria-hidden="true" />
            <span>Active</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-slate-600" aria-hidden="true" />
            <span>Retired</span>
          </span>
        </div>
      </div>

      {loading && !data && (
        <div className="h-48 rounded-lg bg-slate-950/60 border border-slate-800 animate-pulse" aria-busy="true" />
      )}

      {!loading && error && (
        <div className="rounded-lg bg-rose-500/10 border border-rose-500/25 p-4 flex items-center justify-between gap-3 text-xs text-rose-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{error.message || 'Unable to load vehicle type distribution.'}</span>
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
        <div className="space-y-2.5" role="list" aria-label="Vehicle counts by type">
          {series.map((item) => {
            const activePct = maxTotal > 0 ? (item.active / maxTotal) * 100 : 0;
            const retiredPct = maxTotal > 0 ? (item.retired / maxTotal) * 100 : 0;

            return (
              <div key={item.type} role="listitem" className="space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-200 font-medium">{item.type}</span>
                  <span className="font-mono text-[11px] text-slate-300">
                    <span className="text-white font-semibold">{item.total.toLocaleString()}</span>
                    <span className="text-slate-500 ml-1.5">
                      ({item.active} active · {item.retired} retired)
                    </span>
                  </span>
                </div>
                <div
                  className="w-full h-2.5 rounded-full bg-slate-950 border border-slate-800 overflow-hidden flex"
                  aria-hidden="true"
                >
                  {item.active > 0 && (
                    <div
                      className="h-full bg-sky-500 transition-all"
                      style={{ width: `${activePct}%` }}
                    />
                  )}
                  {item.retired > 0 && (
                    <div
                      className="h-full bg-slate-600 transition-all"
                      style={{ width: `${retiredPct}%` }}
                    />
                  )}
                </div>
              </div>
            );
          })}

          {grandTotal === 0 && (
            <p className="text-[11px] text-slate-400 pt-1">
              No vehicles match the selected filter criteria.
            </p>
          )}
        </div>
      )}
    </section>
  );
};
