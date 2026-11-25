import { Filter, RotateCcw, RefreshCw, Calendar, AlertCircle, Info } from 'lucide-react';

const VEHICLE_TYPE_FALLBACK = [
  'Truck',
  'Van',
  'Bus',
  'Trailer',
  'Semi-Trailer',
  'Tanker',
  'Pickup'
];

export const DashboardFilters = ({
  filters,
  filterOptions,
  canFilterVehicles = false,
  canFilterTrips = false,
  hasActiveFilters = false,
  dateValidationError = null,
  isRefreshing = false,
  onVehicleTypeChange,
  onVehicleIdChange,
  onPresetChange,
  onCustomDateRangeChange,
  onGranularityChange,
  onReset,
  onRefresh
}) => {
  const vehicleTypes = filterOptions?.vehicleTypes || VEHICLE_TYPE_FALLBACK;
  const allVehicles = Array.isArray(filterOptions?.vehicles) ? filterOptions.vehicles : [];
  const selectableVehicles = filters.vehicleType
    ? allVehicles.filter((v) => v.type === filters.vehicleType)
    : allVehicles;

  return (
    <section
      aria-label="Dashboard fleet and date range filters"
      className="rounded-xl bg-slate-900/80 border border-slate-800 p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-sky-400" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Operational Filters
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

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
        {/* Vehicle Type Filter */}
        {canFilterVehicles && (
          <div className="space-y-1">
            <label htmlFor="dashboard-vehicle-type" className="block text-[11px] font-medium text-slate-400">
              Vehicle Type
            </label>
            <select
              id="dashboard-vehicle-type"
              value={filters.vehicleType}
              onChange={(e) => onVehicleTypeChange(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-sky-500"
            >
              <option value="">All Vehicle Types</option>
              {vehicleTypes.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Specific Vehicle Filter */}
        {canFilterVehicles && (
          <div className="space-y-1">
            <label htmlFor="dashboard-vehicle-id" className="block text-[11px] font-medium text-slate-400">
              Specific Vehicle
            </label>
            <select
              id="dashboard-vehicle-id"
              value={filters.vehicleId}
              onChange={(e) => onVehicleIdChange(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-sky-500"
            >
              <option value="">
                {filters.vehicleType ? `All ${filters.vehicleType}s` : 'All Vehicles'}
              </option>
              {selectableVehicles.map((v) => (
                <option key={v._id} value={v._id}>
                  {v.registrationNumber} — {v.model} ({v.type})
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Historical Trip Date Range Presets */}
        {canFilterTrips && (
          <div className="space-y-1">
            <span className="block text-[11px] font-medium text-slate-400">
              Historical Trip Activity Range
            </span>
            <div className="flex items-center gap-1.5" role="group" aria-label="Date range presets">
              {[
                { key: '7d', label: 'Last 7 days' },
                { key: '30d', label: 'Last 30 days' },
                { key: 'custom', label: 'Custom' }
              ].map((item) => {
                const active = filters.preset === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onPresetChange(item.key)}
                    aria-pressed={active}
                    className={`flex-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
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
        )}

        {/* Granularity Selector */}
        {canFilterTrips && (
          <div className="space-y-1">
            <label htmlFor="dashboard-granularity" className="block text-[11px] font-medium text-slate-400">
              Trend Interval
            </label>
            <select
              id="dashboard-granularity"
              value={filters.granularity}
              onChange={(e) => onGranularityChange(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-sky-500"
            >
              <option value="auto">Auto (Daily &le; 31d, Weekly &gt; 31d)</option>
              <option value="day">Daily</option>
              <option value="week">Weekly</option>
            </select>
          </div>
        )}
      </div>

      {/* Custom Date Inputs */}
      {canFilterTrips && filters.preset === 'custom' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800/80">
          <div className="space-y-1">
            <label htmlFor="dashboard-start-date" className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
              <Calendar className="w-3.5 h-3.5 text-slate-500" />
              <span>Start Date</span>
            </label>
            <input
              id="dashboard-start-date"
              type="date"
              value={filters.startDate}
              max={filters.endDate || undefined}
              onChange={(e) => onCustomDateRangeChange(e.target.value, filters.endDate)}
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-sky-500"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="dashboard-end-date" className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
              <Calendar className="w-3.5 h-3.5 text-slate-500" />
              <span>End Date</span>
            </label>
            <input
              id="dashboard-end-date"
              type="date"
              value={filters.endDate}
              min={filters.startDate || undefined}
              onChange={(e) => onCustomDateRangeChange(filters.startDate, e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-sky-500"
            />
          </div>
        </div>
      )}

      {/* Validation Error Feedback */}
      {dateValidationError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-300"
        >
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{dateValidationError}</span>
        </div>
      )}

      {/* Scope Distinction Notice */}
      <div className="flex items-start gap-2 text-[11px] text-slate-400 pt-1">
        <Info className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
        <span>
          Date range controls filter <strong className="text-slate-300 font-medium">historical trip activity</strong>. Fleet status, utilization, and vehicle type charts always reflect the <strong className="text-slate-300 font-medium">current snapshot</strong> (filtered by vehicle type/unit), while driver metrics remain global.
        </span>
      </div>
    </section>
  );
};
