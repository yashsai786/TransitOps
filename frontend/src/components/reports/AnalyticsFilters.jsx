import { Filter, RotateCcw, RefreshCw, Calendar, AlertCircle, Info } from 'lucide-react';

const VEHICLE_TYPES = ['Truck', 'Van', 'Bus', 'Trailer', 'Semi-Trailer', 'Tanker', 'Pickup'];

const PRESETS = [
  { key: '7d', label: 'Last 7 days' },
  { key: '30d', label: 'Last 30 days' },
  { key: 'month', label: 'Current month' },
  { key: 'all', label: 'All history' },
  { key: 'custom', label: 'Custom' }
];

export const AnalyticsFilters = ({
  filters,
  vehicleOptions = [],
  hasActiveFilters = false,
  dateValidationError = null,
  isRefreshing = false,
  onVehicleTypeChange,
  onVehicleIdChange,
  onPresetChange,
  onCustomDateRangeChange,
  onReset,
  onRefresh
}) => {
  const selectableVehicles = filters.vehicleType
    ? vehicleOptions.filter((v) => v.type === filters.vehicleType)
    : vehicleOptions;

  return (
    <section
      aria-label="Financial reporting filters"
      className="rounded-xl bg-slate-900/80 border border-slate-800 p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-sky-400" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Reporting Scope &amp; Filters
          </h2>
          {isRefreshing && (
            <span className="text-[11px] text-sky-400 font-medium animate-pulse">
              Updating...
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {hasActiveFilters && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
              <span>Reset Filters</span>
            </button>
          )}
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing || Boolean(dateValidationError)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-sky-400' : 'text-slate-400'}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        {/* Reporting Period Presets */}
        <div className="lg:col-span-1 space-y-1">
          <span className="block text-[11px] font-medium text-slate-400">Reporting Period</span>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Reporting period presets">
            {PRESETS.map((item) => {
              const active = filters.preset === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onPresetChange(item.key)}
                  aria-pressed={active}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    active
                      ? 'bg-sky-600/20 border-sky-500/50 text-sky-300'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Vehicle Type Filter */}
        <div className="space-y-1">
          <label htmlFor="analytics-vehicle-type" className="block text-[11px] font-medium text-slate-400">
            Vehicle Type
          </label>
          <select
            id="analytics-vehicle-type"
            value={filters.vehicleType}
            onChange={(e) => onVehicleTypeChange(e.target.value)}
            className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-sky-500"
          >
            <option value="">All Vehicle Types</option>
            {VEHICLE_TYPES.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </div>

        {/* Specific Vehicle Filter */}
        <div className="space-y-1">
          <label htmlFor="analytics-vehicle-id" className="block text-[11px] font-medium text-slate-400">
            Specific Vehicle
          </label>
          <select
            id="analytics-vehicle-id"
            value={filters.vehicleId}
            onChange={(e) => onVehicleIdChange(e.target.value)}
            className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-sky-500"
          >
            <option value="">
              {filters.vehicleType ? `All ${filters.vehicleType}s` : 'All Vehicles'}
            </option>
            {selectableVehicles.map((v) => (
              <option key={v.vehicleId} value={v.vehicleId}>
                {v.registrationNumber} — {v.model} ({v.type})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Custom Date Range */}
      {filters.preset === 'custom' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800/80">
          <div className="space-y-1">
            <label htmlFor="analytics-start-date" className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
              <Calendar className="w-3.5 h-3.5 text-slate-500" />
              <span>Start Date</span>
            </label>
            <input
              id="analytics-start-date"
              type="date"
              value={filters.startDate}
              max={filters.endDate || undefined}
              onChange={(e) => onCustomDateRangeChange(e.target.value, filters.endDate)}
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-sky-500"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="analytics-end-date" className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
              <Calendar className="w-3.5 h-3.5 text-slate-500" />
              <span>End Date</span>
            </label>
            <input
              id="analytics-end-date"
              type="date"
              value={filters.endDate}
              min={filters.startDate || undefined}
              onChange={(e) => onCustomDateRangeChange(filters.startDate, e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-sky-500"
            />
          </div>
        </div>
      )}

      {dateValidationError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-300"
        >
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{dateValidationError}</span>
        </div>
      )}

      <div className="flex items-start gap-2 text-[11px] text-slate-400 pt-1">
        <Info className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
        <span>
          Fuel purchases use <strong className="text-slate-300 font-medium">FuelLog.date</strong>, expenses use <strong className="text-slate-300 font-medium">Expense.date</strong>, and completed trip distance/efficiency/revenue use <strong className="text-slate-300 font-medium">Trip.completedAt</strong>.
        </span>
      </div>
    </section>
  );
};
