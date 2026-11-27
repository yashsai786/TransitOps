import { Gauge, RefreshCw, AlertCircle } from 'lucide-react';

export const FuelEfficiencyChart = ({
  data,
  loading = false,
  error = null,
  onRetry
}) => {
  const summary = data?.summary || null;
  const vehicles = Array.isArray(data?.vehicles) ? data.vehicles : [];
  const maxEfficiency = vehicles.reduce(
    (max, v) => (v.fuelEfficiency !== null && v.fuelEfficiency > max ? v.fuelEfficiency : max),
    0
  );

  return (
    <section
      aria-label="Vehicle Fuel Efficiency Chart"
      className="rounded-xl bg-slate-900/80 border border-slate-800 p-5 flex flex-col justify-between space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Gauge className="w-4 h-4 text-sky-400" />
            <h3 className="text-sm font-semibold text-white">Fuel Efficiency by Vehicle (km/L)</h3>
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Weighted efficiency: actual completed distance / actual trip fuel consumed
          </p>
        </div>

        {summary && (
          <div className="text-right font-mono">
            <span className="text-xs text-slate-400 block">Fleet Weighted</span>
            <span className="text-sm font-bold text-sky-400">
              {summary.fleetFuelEfficiency !== null && summary.fleetFuelEfficiency !== undefined
                ? `${summary.fleetFuelEfficiency} km/L`
                : 'Not Available'}
            </span>
          </div>
        )}
      </div>

      {loading && !data && (
        <div className="h-52 rounded-lg bg-slate-950/60 border border-slate-800 animate-pulse" aria-busy="true" />
      )}

      {!loading && error && (
        <div className="rounded-lg bg-rose-500/10 border border-rose-500/25 p-4 flex items-center justify-between gap-3 text-xs text-rose-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{error.message || 'Unable to load fuel efficiency report.'}</span>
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
        <>
          {summary && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
              <div className="rounded-lg bg-slate-950/60 border border-slate-800 p-2.5">
                <span className="text-slate-400 block">Measured Distance</span>
                <span className="font-mono font-semibold text-white">
                  {(summary.totalDistance ?? 0).toLocaleString()} km
                </span>
              </div>
              <div className="rounded-lg bg-slate-950/60 border border-slate-800 p-2.5">
                <span className="text-slate-400 block">Fuel Consumed</span>
                <span className="font-mono font-semibold text-white">
                  {(summary.totalFuelConsumed ?? 0).toLocaleString()} L
                </span>
              </div>
              <div className="rounded-lg bg-slate-950/60 border border-slate-800 p-2.5">
                <span className="text-slate-400 block">Eligible Trips</span>
                <span className="font-mono font-semibold text-emerald-400">
                  {summary.eligibleTrips ?? 0}
                </span>
              </div>
              <div className="rounded-lg bg-slate-950/60 border border-slate-800 p-2.5">
                <span className="text-slate-400 block">Excluded Trips</span>
                <span className="font-mono font-semibold text-amber-300">
                  {summary.excludedTrips ?? 0}
                </span>
              </div>
            </div>
          )}

          {vehicles.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">
              No vehicles match the selected filters.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1" role="list" aria-label="Vehicle fuel efficiency bars">
              {vehicles.map((v) => {
                const isAvailable = v.fuelEfficiency !== null && v.fuelEfficiency !== undefined;
                const widthPct =
                  isAvailable && maxEfficiency > 0
                    ? Math.max(4, (v.fuelEfficiency / maxEfficiency) * 100)
                    : 0;

                return (
                  <div key={v.vehicleId} role="listitem" className="space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-200 font-medium truncate">
                        {v.registrationNumber}{' '}
                        <span className="text-slate-500 font-normal">({v.type})</span>
                      </span>
                      <span className="font-mono text-[11px] shrink-0">
                        {isAvailable ? (
                          <span className="text-sky-300 font-semibold">
                            {v.fuelEfficiency} km/L
                          </span>
                        ) : (
                          <span className="text-slate-500 italic">Not Available</span>
                        )}
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
                      {isAvailable && (
                        <div
                          className="h-full rounded-full bg-sky-500 transition-all"
                          style={{ width: `${widthPct}%` }}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
};
