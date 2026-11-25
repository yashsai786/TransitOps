import { Link } from 'react-router-dom';
import {
  Truck,
  Navigation,
  Users,
  TrendingUp,
  Plus,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
  Wrench,
  Clock,
  RefreshCw,
  ArrowUpRight,
  AlertTriangle,
  ShieldAlert
} from 'lucide-react';
import { useHealth } from '../hooks/useHealth.js';
import { useDashboard } from '../hooks/useDashboard.js';
import { useAuth } from '../hooks/useAuth.js';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { PermissionGuard } from '../components/PermissionGuard.jsx';
import { RecentActivity } from '../components/dashboard/RecentActivity.jsx';
import { OperationalAlerts } from '../components/dashboard/OperationalAlerts.jsx';
import { DashboardFilters } from '../components/dashboard/DashboardFilters.jsx';
import { FleetStatusChart } from '../components/dashboard/FleetStatusChart.jsx';
import { FleetUtilizationChart } from '../components/dashboard/FleetUtilizationChart.jsx';
import { VehicleTypeChart } from '../components/dashboard/VehicleTypeChart.jsx';
import { TripActivityChart } from '../components/dashboard/TripActivityChart.jsx';

const formatTimestamp = (value) => {
  if (!value) {
    return '—';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
};

const getProportionWidth = (count, total) => {
  if (!total || total <= 0 || !count || count <= 0) {
    return '0%';
  }
  return `${Math.min(100, Math.max(4, Math.round((count / total) * 100)))}%`;
};

export const HomePage = () => {
  const { data: healthData, error: healthError, refetch: refetchHealth } = useHealth();
  const {
    data: dashboard,
    loading,
    refreshing,
    error,
    refreshError,
    lastUpdated,
    refresh,
    filters,
    hasActiveFilters,
    dateValidationError,
    setVehicleType,
    setVehicleId,
    applyPreset,
    setCustomDateRange,
    setGranularity,
    resetFilters,
    charts,
    chartsLoading,
    chartsRefreshing,
    chartsError,
    retryCharts,
    activities,
    activityLoading,
    activityError,
    retryActivity,
    alerts,
    alertCountsBySeverity,
    alertsLoading,
    alertsError,
    retryAlerts
  } = useDashboard();
  const { hasAnyPermission } = useAuth();

  const canAccessVehicles = hasAnyPermission(['vehicles:read', 'vehicles:manage']);
  const canAccessDrivers = hasAnyPermission([
    'drivers:read',
    'drivers:manage',
    'drivers:safety:read',
    'drivers:compliance:read'
  ]);
  const canAccessTrips = hasAnyPermission(['trips:read', 'trips:manage']);
  const canAccessMaintenance = hasAnyPermission(['maintenance:read', 'maintenance:manage']);
  const canAccessFuel = hasAnyPermission(['fuel:read', 'fuel:manage', 'finance:read']);
  const canAccessExpenses = hasAnyPermission(['expenses:read', 'expenses:manage', 'finance:read']);

  const authorizedEntityPaths = {
    vehicle: canAccessVehicles,
    driver: canAccessDrivers,
    trip: canAccessTrips,
    maintenance: canAccessMaintenance,
    fuel: canAccessFuel,
    expense: canAccessExpenses
  };

  const isHealthOffline = Boolean(healthError || (healthData && !healthData.database?.connected));
  const isUnauthorized = error?.status === 403;

  const vehicles = dashboard?.vehicles || null;
  const drivers = dashboard?.drivers || null;
  const trips = dashboard?.trips || null;
  const maintenance = dashboard?.maintenance || null;
  const utilization = dashboard?.utilization || null;
  const availability = dashboard?.availability || null;
  const authorizedSections = dashboard?.authorizedSections || {};

  // Build only KPI cards for sections the current user is authorized to view
  const kpiCards = [];

  if (vehicles) {
    kpiCards.push(
      {
        title: 'Active Fleet',
        value: vehicles.activeFleet.toLocaleString(),
        subtext: `${vehicles.availableVehicles} Available · ${vehicles.onTripVehicles} On Trip · ${vehicles.inShopVehicles} In Shop`,
        icon: Truck,
        color: 'text-sky-400',
        bgColor: 'bg-sky-500/10',
        borderColor: 'border-sky-500/20',
        to: canAccessVehicles ? '/vehicles' : null
      },
      {
        title: 'Available Vehicles',
        value: vehicles.availableVehicles.toLocaleString(),
        subtext: availability
          ? `${availability.operationallyEligibleVehicles} operationally eligible (${availability.percentage}% of active)`
          : `${vehicles.totalVehicles} total registered`,
        icon: CheckCircle2,
        color: 'text-emerald-400',
        bgColor: 'bg-emerald-500/10',
        borderColor: 'border-emerald-500/20',
        to: canAccessVehicles ? '/vehicles' : null
      },
      {
        title: 'Vehicles In Maintenance',
        value: vehicles.inShopVehicles.toLocaleString(),
        subtext: maintenance
          ? `${maintenance.activeMaintenance} active In Progress work order(s)`
          : 'Currently marked In Shop',
        icon: Wrench,
        color: 'text-amber-400',
        bgColor: 'bg-amber-500/10',
        borderColor: 'border-amber-500/20',
        to: canAccessMaintenance ? '/maintenance' : canAccessVehicles ? '/vehicles' : null
      }
    );
  }

  if (trips) {
    kpiCards.push(
      {
        title: 'Active Trips',
        value: trips.activeTrips.toLocaleString(),
        subtext: `${trips.completedTrips} Completed · ${trips.cancelledTrips} Cancelled`,
        icon: Navigation,
        color: 'text-sky-400',
        bgColor: 'bg-sky-500/10',
        borderColor: 'border-sky-500/20',
        to: canAccessTrips ? '/dispatches' : null
      },
      {
        title: 'Pending Dispatches',
        value: trips.pendingDispatches.toLocaleString(),
        subtext: `${trips.totalTrips} total trip records`,
        icon: Clock,
        color: 'text-slate-300',
        bgColor: 'bg-slate-700/30',
        borderColor: 'border-slate-700',
        to: canAccessTrips ? '/dispatches' : null
      }
    );
  }

  if (drivers) {
    const hasFleetFilter = Boolean(filters.vehicleType || filters.vehicleId);
    kpiCards.push({
      title: hasFleetFilter ? 'Drivers On Duty (Global)' : 'Drivers On Duty',
      value: drivers.onDutyDrivers.toLocaleString(),
      subtext: `${drivers.availableDrivers} Available · ${drivers.onTripDrivers} On Trip`,
      icon: Users,
      color: 'text-indigo-400',
      bgColor: 'bg-indigo-500/10',
      borderColor: 'border-indigo-500/20',
      to: canAccessDrivers ? '/drivers' : null
    });
  }

  if (utilization) {
    kpiCards.push({
      title: 'Fleet Utilization',
      value: `${utilization.percentage}%`,
      subtext: `${utilization.numerator} of ${utilization.denominator} active vehicles currently on trip`,
      icon: TrendingUp,
      color: 'text-amber-400',
      bgColor: 'bg-amber-500/10',
      borderColor: 'border-amber-500/20',
      to: null
    });
  }

  const isEmptyDatabase =
    Boolean(dashboard) &&
    (!vehicles || vehicles.totalVehicles === 0) &&
    (!drivers || drivers.totalDrivers === 0) &&
    (!trips || trips.totalTrips === 0) &&
    (!maintenance ||
      maintenance.scheduledMaintenance +
        maintenance.activeMaintenance +
        maintenance.completedMaintenance +
        maintenance.cancelledMaintenance ===
        0);

  return (
    <div className="space-y-8">
      {/* Health / Database Connectivity Banner */}
      {isHealthOffline && (
        <div className="flex items-center justify-between p-4 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-300 text-xs">
          <div className="flex items-center gap-3">
            <AlertCircle className="w-4 h-4 shrink-0 text-amber-400" />
            <span>
              {healthError
                ? 'Unable to communicate with the TransitOps backend service.'
                : 'TransitOps database service is initializing. Fleet metrics will resume once connected.'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              refetchHealth();
              refresh();
            }}
            className="px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 transition-colors font-medium"
          >
            Retry Connection
          </button>
        </div>
      )}

      {/* Operations Header with Refresh & Authorized Dispatch Link */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-slate-800">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Operations Overview</h1>
          <p className="text-xs text-slate-400 mt-1">
            Fleet readiness, dispatch queues, driver availability, and maintenance snapshot.
          </p>
          {lastUpdated && (
            <p className="text-[11px] text-slate-500 mt-1 font-mono">
              Last updated: {formatTimestamp(lastUpdated)}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <button
            type="button"
            onClick={refresh}
            disabled={loading || refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-800 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-sky-400' : 'text-slate-400'}`} />
            <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>

          <PermissionGuard anyPermissions={['trips:create', 'trips:dispatch', 'trips:manage']}>
            <Link
              to="/dispatches"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 text-white shadow-sm shadow-sky-600/30 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Dispatch</span>
            </Link>
          </PermissionGuard>
        </div>
      </div>

      {/* Refresh Failure Warning (Preserves Previously Loaded Data) */}
      {refreshError && dashboard && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              Refresh failed ({refreshError.message || 'server unavailable'}). Displaying previously loaded metrics—data may be stale.
            </span>
          </div>
          <button
            type="button"
            onClick={refresh}
            disabled={refreshing}
            className="px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 font-medium shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Fleet & Historical Date Range Filters */}
      {(canAccessVehicles || canAccessTrips) && !isUnauthorized && (
        <DashboardFilters
          filters={filters}
          filterOptions={charts?.filterOptions}
          canFilterVehicles={canAccessVehicles}
          canFilterTrips={canAccessTrips}
          hasActiveFilters={hasActiveFilters}
          dateValidationError={dateValidationError}
          isRefreshing={refreshing || chartsRefreshing}
          onVehicleTypeChange={setVehicleType}
          onVehicleIdChange={setVehicleId}
          onPresetChange={applyPreset}
          onCustomDateRangeChange={setCustomDateRange}
          onGranularityChange={setGranularity}
          onReset={resetFilters}
          onRefresh={refresh}
        />
      )}

      {/* Initial Loading Skeletons (Never Shows Zero Placeholders) */}
      {loading && (
        <div className="space-y-6" aria-busy="true" aria-label="Loading dashboard metrics">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="h-28 rounded-xl bg-slate-900/70 border border-slate-800 animate-pulse"
              />
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {Array.from({ length: 2 }).map((_, idx) => (
              <div
                key={idx}
                className="h-56 rounded-xl bg-slate-900/70 border border-slate-800 animate-pulse"
              />
            ))}
          </div>
        </div>
      )}

      {/* Initial API Failure State */}
      {!loading && error && !dashboard && (
        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-10 flex flex-col items-center justify-center text-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/10 border border-rose-500/25 flex items-center justify-center text-rose-400">
            {isUnauthorized ? (
              <ShieldAlert className="w-6 h-6" />
            ) : (
              <AlertCircle className="w-6 h-6" />
            )}
          </div>
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-white">
              {isUnauthorized ? 'Dashboard Access Restricted' : 'Unable to Load Operational Metrics'}
            </h2>
            <p className="text-xs text-slate-400 max-w-md">
              {isUnauthorized
                ? 'Your current role does not have permission to view dashboard overview metrics.'
                : error.message || 'An unexpected error occurred while fetching operational KPIs.'}
            </p>
          </div>
          {!isUnauthorized && (
            <button
              type="button"
              onClick={refresh}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      {/* Live Dashboard Content */}
      {!loading && dashboard && (
        <>
          {isEmptyDatabase && (
            <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-5 flex items-start gap-3 text-xs text-slate-300">
              <AlertCircle className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-white">Operational Registry Empty</p>
                <p className="text-slate-400 mt-0.5">
                  No fleet vehicles, drivers, trips, or maintenance records have been recorded yet. All authorized metrics below reflect actual zero counts.
                </p>
              </div>
            </div>
          )}

          {/* Primary KPI Cards */}
          {kpiCards.length > 0 && (
            <section aria-label="Primary operational KPIs" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {kpiCards.map((card) => {
                const Icon = card.icon;
                const inner = (
                  <>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-slate-400">{card.title}</span>
                      <div className={`p-2 rounded-lg ${card.bgColor} ${card.borderColor} border`}>
                        <Icon className={`w-4 h-4 ${card.color}`} />
                      </div>
                    </div>

                    <div className="mt-4">
                      <div className="text-2xl font-bold text-white tracking-tight font-mono">
                        {card.value}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1 font-medium flex items-center justify-between gap-2">
                        <span>{card.subtext}</span>
                        {card.to && <ArrowUpRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />}
                      </div>
                    </div>
                  </>
                );

                return card.to ? (
                  <Link
                    key={card.title}
                    to={card.to}
                    className="p-5 rounded-xl bg-slate-900/80 border border-slate-800/90 hover:border-slate-700 shadow-sm flex flex-col justify-between transition-colors"
                  >
                    {inner}
                  </Link>
                ) : (
                  <div
                    key={card.title}
                    className="p-5 rounded-xl bg-slate-900/80 border border-slate-800/90 shadow-sm flex flex-col justify-between"
                  >
                    {inner}
                  </div>
                );
              })}
            </section>
          )}

          {/* Authorized Operational Overview Panels */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* 1. Fleet Status Overview */}
            {vehicles && (
              <section className="rounded-xl bg-slate-900/80 border border-slate-800 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Truck className="w-4 h-4 text-sky-400" />
                    <h2 className="text-sm font-semibold text-white">Fleet Status Overview</h2>
                  </div>
                  {canAccessVehicles && (
                    <Link
                      to="/vehicles"
                      className="text-xs text-sky-400 hover:text-sky-300 inline-flex items-center gap-1"
                    >
                      <span>View Fleet</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </Link>
                  )}
                </div>

                <div className="space-y-3 text-xs">
                  {[
                    { label: 'Available', count: vehicles.availableVehicles, bar: 'bg-emerald-500', badge: 'available' },
                    { label: 'On Trip', count: vehicles.onTripVehicles, bar: 'bg-sky-500', badge: 'on trip' },
                    { label: 'In Shop', count: vehicles.inShopVehicles, bar: 'bg-amber-500', badge: 'in shop' },
                    { label: 'Retired', count: vehicles.retiredVehicles, bar: 'bg-slate-600', badge: 'retired' }
                  ].map((row) => (
                    <div key={row.label} className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <StatusBadge status={row.badge} text={row.label} size="xs" />
                        <span className="font-mono font-semibold text-slate-200">
                          {row.count.toLocaleString()}
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${row.bar}`}
                          style={{ width: getProportionWidth(row.count, vehicles.totalVehicles) }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                {availability && availability.inconsistentAvailableVehicles > 0 && (
                  <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 flex items-start gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                    <span>
                      {availability.inconsistentAvailableVehicles} Available vehicle(s) have conflicting active trips or maintenance orders.
                    </span>
                  </div>
                )}

                <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
                  <span>Total Registered Vehicles</span>
                  <span className="font-mono font-semibold text-white">
                    {vehicles.totalVehicles.toLocaleString()}
                  </span>
                </div>
              </section>
            )}

            {/* 2. Driver Overview */}
            {drivers && (
              <section className="rounded-xl bg-slate-900/80 border border-slate-800 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-indigo-400" />
                    <h2 className="text-sm font-semibold text-white">Driver Overview</h2>
                  </div>
                  {canAccessDrivers && (
                    <Link
                      to="/drivers"
                      className="text-xs text-sky-400 hover:text-sky-300 inline-flex items-center gap-1"
                    >
                      <span>View Drivers</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </Link>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                  <div className="rounded-lg bg-slate-950/60 border border-slate-800 p-3">
                    <span className="text-[11px] text-slate-400 block">Available</span>
                    <span className="text-base font-bold font-mono text-emerald-400 mt-0.5 block">
                      {drivers.availableDrivers.toLocaleString()}
                    </span>
                  </div>
                  <div className="rounded-lg bg-slate-950/60 border border-slate-800 p-3">
                    <span className="text-[11px] text-slate-400 block">On Trip</span>
                    <span className="text-base font-bold font-mono text-sky-400 mt-0.5 block">
                      {drivers.onTripDrivers.toLocaleString()}
                    </span>
                  </div>
                  <div className="rounded-lg bg-slate-950/60 border border-slate-800 p-3">
                    <span className="text-[11px] text-slate-400 block">Dispatch Eligible</span>
                    <span className="text-base font-bold font-mono text-white mt-0.5 block">
                      {drivers.eligibleDrivers.toLocaleString()}
                    </span>
                  </div>
                  <div className="rounded-lg bg-slate-950/60 border border-slate-800 p-3">
                    <span className="text-[11px] text-slate-400 block">Off Duty</span>
                    <span className="text-base font-bold font-mono text-slate-300 mt-0.5 block">
                      {drivers.offDutyDrivers.toLocaleString()}
                    </span>
                  </div>
                  <div className="rounded-lg bg-slate-950/60 border border-slate-800 p-3">
                    <span className="text-[11px] text-slate-400 block">Suspended</span>
                    <span className="text-base font-bold font-mono text-rose-400 mt-0.5 block">
                      {drivers.suspendedDrivers.toLocaleString()}
                    </span>
                  </div>
                  <div className="rounded-lg bg-slate-950/60 border border-slate-800 p-3">
                    <span className="text-[11px] text-slate-400 block">Total Drivers</span>
                    <span className="text-base font-bold font-mono text-slate-200 mt-0.5 block">
                      {drivers.totalDrivers.toLocaleString()}
                    </span>
                  </div>
                </div>

                {authorizedSections.driverCompliance && (
                  <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5 text-slate-300">
                      <ShieldCheck className="w-3.5 h-3.5 text-sky-400" />
                      <span>Licence Compliance:</span>
                    </div>
                    <div className="flex items-center gap-3 font-mono">
                      <span className={drivers.expiredLicenses > 0 ? 'text-rose-400 font-semibold' : 'text-slate-400'}>
                        {drivers.expiredLicenses} Expired
                      </span>
                      <span className={drivers.expiringSoonLicenses > 0 ? 'text-amber-300 font-semibold' : 'text-slate-400'}>
                        {drivers.expiringSoonLicenses} Expiring Soon
                      </span>
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* 3. Trip Overview */}
            {trips && (
              <section className="rounded-xl bg-slate-900/80 border border-slate-800 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Navigation className="w-4 h-4 text-sky-400" />
                    <h2 className="text-sm font-semibold text-white">Trip Overview</h2>
                  </div>
                  {canAccessTrips && (
                    <Link
                      to="/dispatches"
                      className="text-xs text-sky-400 hover:text-sky-300 inline-flex items-center gap-1"
                    >
                      <span>View Dispatches</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </Link>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="rounded-lg bg-slate-950/60 border border-slate-800 p-3">
                    <StatusBadge status="draft" text="Draft" size="xs" />
                    <span className="text-lg font-bold font-mono text-white mt-2 block">
                      {trips.draftTrips.toLocaleString()}
                    </span>
                  </div>
                  <div className="rounded-lg bg-slate-950/60 border border-slate-800 p-3">
                    <StatusBadge status="dispatched" text="Dispatched" size="xs" />
                    <span className="text-lg font-bold font-mono text-sky-400 mt-2 block">
                      {trips.activeTrips.toLocaleString()}
                    </span>
                  </div>
                  <div className="rounded-lg bg-slate-950/60 border border-slate-800 p-3">
                    <StatusBadge status="completed" text="Completed" size="xs" />
                    <span className="text-lg font-bold font-mono text-emerald-400 mt-2 block">
                      {trips.completedTrips.toLocaleString()}
                    </span>
                  </div>
                  <div className="rounded-lg bg-slate-950/60 border border-slate-800 p-3">
                    <StatusBadge status="cancelled" text="Cancelled" size="xs" />
                    <span className="text-lg font-bold font-mono text-rose-400 mt-2 block">
                      {trips.cancelledTrips.toLocaleString()}
                    </span>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
                  <span>Total Recorded Trips</span>
                  <span className="font-mono font-semibold text-white">
                    {trips.totalTrips.toLocaleString()}
                  </span>
                </div>
              </section>
            )}

            {/* 4. Maintenance Overview */}
            {maintenance && (
              <section className="rounded-xl bg-slate-900/80 border border-slate-800 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Wrench className="w-4 h-4 text-amber-400" />
                    <h2 className="text-sm font-semibold text-white">Maintenance Overview</h2>
                  </div>
                  {canAccessMaintenance && (
                    <Link
                      to="/maintenance"
                      className="text-xs text-sky-400 hover:text-sky-300 inline-flex items-center gap-1"
                    >
                      <span>View Work Orders</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </Link>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                  <div className="rounded-lg bg-slate-950/60 border border-slate-800 p-3">
                    <StatusBadge status="scheduled" text="Scheduled" size="xs" />
                    <span className="text-lg font-bold font-mono text-white mt-2 block">
                      {maintenance.scheduledMaintenance.toLocaleString()}
                    </span>
                  </div>
                  <div className="rounded-lg bg-slate-950/60 border border-slate-800 p-3">
                    <StatusBadge status="in progress" text="In Progress" size="xs" />
                    <span className="text-lg font-bold font-mono text-amber-400 mt-2 block">
                      {maintenance.activeMaintenance.toLocaleString()}
                    </span>
                  </div>
                  <div className="rounded-lg bg-slate-950/60 border border-slate-800 p-3">
                    <span className="text-[11px] text-rose-300 font-medium block">Overdue Scheduled</span>
                    <span
                      className={`text-lg font-bold font-mono mt-2 block ${
                        maintenance.overdueScheduledMaintenance > 0 ? 'text-rose-400' : 'text-slate-300'
                      }`}
                    >
                      {maintenance.overdueScheduledMaintenance.toLocaleString()}
                    </span>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
                  <span>Completed / Cancelled Orders</span>
                  <span className="font-mono text-slate-200">
                    {maintenance.completedMaintenance.toLocaleString()} Completed ·{' '}
                    {maintenance.cancelledMaintenance.toLocaleString()} Cancelled
                  </span>
                </div>
              </section>
            )}
          </div>
        </>
      )}

      {/* Independent Operational Visualizations */}
      {(canAccessVehicles || canAccessTrips) && !isUnauthorized && (
        <div className="space-y-6">
          {canAccessVehicles && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <FleetStatusChart
                data={charts?.fleetStatus}
                loading={chartsLoading}
                error={chartsError}
                onRetry={retryCharts}
                canViewVehicles={canAccessVehicles}
              />
              <FleetUtilizationChart
                data={charts?.utilization}
                loading={chartsLoading}
                error={chartsError}
                onRetry={retryCharts}
              />
              <VehicleTypeChart
                data={charts?.vehicleTypes}
                loading={chartsLoading}
                error={chartsError}
                onRetry={retryCharts}
              />
            </div>
          )}

          {canAccessTrips && (
            <TripActivityChart
              data={charts?.tripActivity}
              loading={chartsLoading}
              error={chartsError}
              onRetry={retryCharts}
            />
          )}
        </div>
      )}

      {/* Independent Operational Alerts & Recent Activity Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <OperationalAlerts
          alerts={alerts}
          countsBySeverity={alertCountsBySeverity}
          loading={alertsLoading}
          error={alertsError}
          onRetry={retryAlerts}
          authorizedPaths={authorizedEntityPaths}
        />

        <RecentActivity
          activities={activities}
          loading={activityLoading}
          error={activityError}
          onRetry={retryActivity}
          authorizedPaths={authorizedEntityPaths}
        />
      </div>
    </div>
  );
};
