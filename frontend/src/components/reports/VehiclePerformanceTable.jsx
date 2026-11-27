import { ArrowUpDown, ChevronLeft, ChevronRight, Info } from 'lucide-react';

const formatInr = (value) => {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'Not Available';
  }
  return `₹${value.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
};

const renderRoiBadge = (roi) => {
  if (!roi || !roi.calculable || roi.percentage === null || roi.percentage === undefined) {
    return (
      <span
        title={roi?.unavailableReason || 'Required revenue, acquisition cost, or reconciliation missing'}
        className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-slate-800 text-slate-400 border border-slate-700"
      >
        Not Available
      </span>
    );
  }
  const pct = roi.percentage;
  const style =
    pct > 0
      ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
      : pct < 0
        ? 'bg-rose-500/10 text-rose-300 border-rose-500/30'
        : 'bg-slate-800 text-slate-200 border-slate-700';

  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-mono font-semibold border ${style}`}>
      {pct > 0 ? `+${pct}%` : `${pct}%`}
    </span>
  );
};

export const VehiclePerformanceTable = ({
  costVehicles = [],
  perfVehicles = [],
  fuelVehicles = [],
  pagination = { page: 1, limit: 10, totalRecords: 0, totalPages: 0 },
  sortBy = 'totalOperatingCost',
  sortOrder = 'desc',
  canViewFinance = false,
  periodLabel = 'Selected Period',
  loading = false,
  onSort,
  onPageChange
}) => {
  const perfMap = new Map(perfVehicles.map((v) => [v.vehicleId, v]));
  const fuelMap = new Map(fuelVehicles.map((v) => [v.vehicleId, v]));

  const rows = costVehicles.map((v) => {
    const perf = perfMap.get(v.vehicleId);
    const fuel = fuelMap.get(v.vehicleId);
    return {
      ...v,
      ...(perf || {}),
      totalFuelConsumed: fuel?.totalFuelConsumed ?? null,
      fuelEfficiency: fuel?.fuelEfficiency ?? null
    };
  });

  const SortHeader = ({ field, label }) => {
    const active = sortBy === field;
    return (
      <button
        type="button"
        onClick={() => onSort(field)}
        className={`inline-flex items-center gap-1 text-left font-semibold transition-colors ${
          active ? 'text-sky-400' : 'text-slate-300 hover:text-white'
        }`}
      >
        <span>{label}</span>
        <ArrowUpDown className="w-3 h-3 shrink-0" />
        {active && (
          <span className="text-[10px] uppercase">{sortOrder}</span>
        )}
      </button>
    );
  };

  return (
    <section
      aria-label="Vehicle Financial Performance Table"
      className="rounded-xl bg-slate-900/80 border border-slate-800 overflow-hidden"
    >
      <div className="p-5 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-white">Vehicle Financial Performance</h3>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Per-vehicle expenditure, measured distance, fuel efficiency, cost/km, and {periodLabel} ROI
          </p>
        </div>
        <span className="text-[11px] font-mono text-slate-400">
          {pagination.totalRecords ?? rows.length} vehicle(s) total
        </span>
      </div>

      {canViewFinance && (
        <div className="px-5 py-2.5 bg-slate-950/60 border-b border-slate-800 flex items-start gap-2 text-[11px] text-slate-400">
          <Info className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
          <span>
            <strong className="text-slate-300 font-medium">Project ROI Formula:</strong>{' '}
            ((Revenue &minus; Fuel Cost &minus; Maintenance Cost) / Acquisition Cost) &times; 100.
            Excludes other operational costs (tolls, insurance, permits, parking, fines); operating surplus and margin are shown separately.
          </span>
        </div>
      )}

      {loading && rows.length === 0 ? (
        <div className="p-6 space-y-2" aria-busy="true">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-10 rounded bg-slate-950/60 animate-pulse" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-400">
          No vehicles match the selected filters.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/70 text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-3 px-4">
                  <SortHeader field="registrationNumber" label="Vehicle" />
                </th>
                <th className="py-3 px-3 text-right">Trips</th>
                <th className="py-3 px-3 text-right">
                  <SortHeader field="actualMeasuredDistance" label="Distance" />
                </th>
                <th className="py-3 px-3 text-right">Consumed</th>
                <th className="py-3 px-3 text-right">Efficiency</th>
                <th className="py-3 px-3 text-right">
                  <SortHeader field="fuelPurchaseCost" label="Fuel Cost" />
                </th>
                <th className="py-3 px-3 text-right">
                  <SortHeader field="maintenanceExpenseCost" label="Maint." />
                </th>
                <th className="py-3 px-3 text-right">
                  <SortHeader field="otherOperationalExpenseCost" label="Other" />
                </th>
                <th className="py-3 px-3 text-right">
                  <SortHeader field="totalOperatingCost" label="Total OpCost" />
                </th>
                <th className="py-3 px-3 text-right">
                  <SortHeader field="costPerKilometre" label="Cost/km" />
                </th>
                {canViewFinance && (
                  <>
                    <th className="py-3 px-3 text-right">
                      <SortHeader field="acquisitionCost" label="Acq. Cost" />
                    </th>
                    <th className="py-3 px-3 text-right">
                      <SortHeader field="actualRevenue" label="Revenue" />
                    </th>
                    <th className="py-3 px-4 text-right">
                      <SortHeader field="roi" label="ROI" />
                    </th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {rows.map((row) => (
                <tr key={row.vehicleId} className="hover:bg-slate-800/30 transition-colors">
                  <td className="py-3 px-4 whitespace-nowrap">
                    <div className="font-semibold text-white font-mono">{row.registrationNumber}</div>
                    <div className="text-[11px] text-slate-400">
                      {row.model} · {row.type}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-slate-300">
                    {row.completedTrips ?? 0}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-slate-200 whitespace-nowrap">
                    {(row.actualMeasuredDistance ?? 0).toLocaleString()} km
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-slate-300 whitespace-nowrap">
                    {row.totalFuelConsumed !== null
                      ? `${row.totalFuelConsumed.toLocaleString()} L`
                      : '—'}
                  </td>
                  <td className="py-3 px-3 text-right font-mono whitespace-nowrap">
                    {row.fuelEfficiency !== null && row.fuelEfficiency !== undefined ? (
                      <span className="text-sky-300">{row.fuelEfficiency} km/L</span>
                    ) : (
                      <span className="text-slate-500 italic">Not Available</span>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-slate-200 whitespace-nowrap">
                    {formatInr(row.fuelPurchaseCost)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-slate-200 whitespace-nowrap">
                    {formatInr(row.maintenanceExpenseCost)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-slate-200 whitespace-nowrap">
                    {formatInr(row.otherOperationalExpenseCost)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono font-semibold text-white whitespace-nowrap">
                    {formatInr(row.totalOperatingCost)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-slate-200 whitespace-nowrap">
                    {row.costPerKilometre !== null && row.costPerKilometre !== undefined ? (
                      `${formatInr(row.costPerKilometre)}/km`
                    ) : (
                      <span className="text-slate-500 italic">Not Available</span>
                    )}
                  </td>
                  {canViewFinance && (
                    <>
                      <td className="py-3 px-3 text-right font-mono text-slate-300 whitespace-nowrap">
                        {formatInr(row.acquisitionCost)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono whitespace-nowrap">
                        {row.actualRevenue !== null && row.actualRevenue !== undefined ? (
                          <div>
                            <span className="text-emerald-300">{formatInr(row.actualRevenue)}</span>
                            {row.operatingSurplus !== null && row.operatingSurplus !== undefined && (
                              <span className="block text-[10px] text-slate-400">
                                Surplus: {formatInr(row.operatingSurplus)}
                                {row.operatingMargin !== null ? ` (${row.operatingMargin}%)` : ''}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-500 italic">Not Available</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {renderRoiBadge(row.roi)}
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pagination.totalPages > 1 && (
        <div className="px-5 py-3 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
          <span>
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={pagination.page <= 1}
              onClick={() => onPageChange(pagination.page - 1)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 hover:border-slate-700 text-slate-200 disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </button>
            <button
              type="button"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => onPageChange(pagination.page + 1)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 hover:border-slate-700 text-slate-200 disabled:opacity-40"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
