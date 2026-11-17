import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Wrench,
  Search,
  RefreshCw,
  RotateCcw,
  AlertCircle,
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  X,
  Eye
} from 'lucide-react';
import { getMaintenanceLogs } from '../services/maintenanceService.js';
import { getVehicles } from '../services/vehicleService.js';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { MaintenanceDetailsModal } from '../components/maintenance/MaintenanceDetailsModal.jsx';
import { useAuth } from '../hooks/useAuth.js';

const MAINTENANCE_STATUSES = [
  'Scheduled',
  'In Progress',
  'Completed',
  'Cancelled'
];

const MAINTENANCE_TYPES = [
  'Routine Service',
  'Oil Change',
  'Brake Overhaul',
  'Engine Diagnostics',
  'Tire Replacement',
  'Transmission Repair',
  'Electrical Inspection',
  'Emergency Repair',
  'Other'
];

const SORT_FIELDS = [
  { value: 'createdAt', label: 'Recently Created' },
  { value: 'startDate', label: 'Scheduled Date' },
  { value: 'completionDate', label: 'Completion Date' },
  { value: 'cost', label: 'Maintenance Cost' },
  { value: 'maintenanceType', label: 'Maintenance Type' },
  { value: 'status', label: 'Status' }
];

const DEFAULT_PAGE_SIZE = 10;

const formatReference = (id) => {
  if (typeof id !== 'string' || id.length < 8) {
    return id || '—';
  }
  return `…${id.slice(-8).toUpperCase()}`;
};

const formatDate = (value) => {
  if (!value) {
    return 'Not Recorded';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return 'Not Recorded';
  }
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
};

const getCostTag = (status) => {
  if (status === 'Completed') {
    return 'Final';
  }
  if (status === 'Cancelled') {
    return 'Incurred';
  }
  return 'Est.';
};

export const MaintenancePage = () => {
  const { hasAnyPermission } = useAuth();
  const canReadVehicles = hasAnyPermission(['vehicles:read', 'vehicles:manage']);

  const [maintenanceLogs, setMaintenanceLogs] = useState([]);
  const [vehicleOptions, setVehicleOptions] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: DEFAULT_PAGE_SIZE,
    totalRecords: 0,
    totalPages: 0,
    hasNextPage: false,
    hasPrevPage: false
  });

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [vehicleFilter, setVehicleFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [startDateFilter, setStartDateFilter] = useState('');
  const [endDateFilter, setEndDateFilter] = useState('');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState('desc');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedLog, setSelectedLog] = useState(null);

  const requestSequenceRef = useRef(0);
  const abortControllerRef = useRef(null);
  const isInitialSearchRef = useRef(true);

  useEffect(() => {
    if (isInitialSearchRef.current) {
      isInitialSearchRef.current = false;
      return undefined;
    }

    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 350);

    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!canReadVehicles) {
      return undefined;
    }

    const controller = new AbortController();
    getVehicles({ limit: 100, sortBy: 'registrationNumber', sortOrder: 'asc' }, { signal: controller.signal })
      .then((res) => {
        setVehicleOptions(res.vehicles || []);
      })
      .catch(() => {
        // Vehicle filter dropdown is optional; keep maintenance page usable if unavailable
      });

    return () => controller.abort();
  }, [canReadVehicles]);

  const fetchMaintenanceLogs = useCallback(async () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    const requestId = ++requestSequenceRef.current;

    setLoading(true);
    setError(null);

    try {
      const result = await getMaintenanceLogs(
        {
          search: debouncedSearch,
          status: statusFilter,
          vehicleId: vehicleFilter,
          maintenanceType: typeFilter,
          startDate: startDateFilter,
          endDate: endDateFilter,
          sortBy,
          sortOrder,
          page,
          limit: DEFAULT_PAGE_SIZE
        },
        { signal: controller.signal }
      );

      if (requestId !== requestSequenceRef.current) {
        return;
      }

      setMaintenanceLogs(result.maintenanceLogs);
      setPagination(result.pagination);
    } catch (err) {
      if (err?.code === 'ERR_CANCELED' || controller.signal.aborted) {
        return;
      }
      if (requestId !== requestSequenceRef.current) {
        return;
      }
      setError(err);
      setMaintenanceLogs([]);
    } finally {
      if (requestId === requestSequenceRef.current && !controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [
    debouncedSearch,
    statusFilter,
    vehicleFilter,
    typeFilter,
    startDateFilter,
    endDateFilter,
    sortBy,
    sortOrder,
    page
  ]);

  useEffect(() => {
    fetchMaintenanceLogs();

    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [fetchMaintenanceLogs]);

  const hasSearchOrFilterCriteria = Boolean(
    debouncedSearch ||
      statusFilter ||
      vehicleFilter ||
      typeFilter ||
      startDateFilter ||
      endDateFilter
  );
  const hasActiveFilters = Boolean(
    searchInput ||
      statusFilter ||
      vehicleFilter ||
      typeFilter ||
      startDateFilter ||
      endDateFilter ||
      sortBy !== 'createdAt' ||
      sortOrder !== 'desc'
  );

  const handleResetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setStatusFilter('');
    setVehicleFilter('');
    setTypeFilter('');
    setStartDateFilter('');
    setEndDateFilter('');
    setSortBy('createdAt');
    setSortOrder('desc');
    setPage(1);
  };

  const handleToggleSortOrder = () => {
    setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    setPage(1);
  };

  const handleRetry = () => {
    fetchMaintenanceLogs();
  };

  const isUnauthorized = error?.status === 403;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-400">
              <Wrench className="w-5 h-5" />
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
              Maintenance Management
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Monitor scheduled, active, and completed fleet servicing records and shop assignments.
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleRetry}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-800 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-sky-400' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Search, Filters & Sorting */}
      <section
        aria-label="Maintenance filters and search"
        className="rounded-2xl bg-slate-900/70 border border-slate-800 p-4 space-y-3"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Search Input */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search type or description..."
              aria-label="Search maintenance logs"
              className="w-full pl-9 pr-8 py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setDebouncedSearch('');
                  setPage(1);
                }}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by maintenance status"
            className="px-3 py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
          >
            <option value="">All Statuses</option>
            {MAINTENANCE_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>

          {/* Maintenance Type Filter */}
          <select
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by maintenance type"
            className="px-3 py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
          >
            <option value="">All Maintenance Types</option>
            {MAINTENANCE_TYPES.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>

          {/* Vehicle Filter */}
          <select
            value={vehicleFilter}
            onChange={(e) => {
              setVehicleFilter(e.target.value);
              setPage(1);
            }}
            disabled={!canReadVehicles}
            aria-label="Filter by vehicle"
            className="px-3 py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500 disabled:opacity-50"
          >
            <option value="">
              {canReadVehicles ? 'All Vehicles' : 'Vehicle filter unavailable'}
            </option>
            {vehicleOptions.map((vehicle) => (
              <option key={vehicle._id} value={vehicle._id}>
                {vehicle.registrationNumber} — {vehicle.model}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          {/* Date Range Filters */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label htmlFor="maint-start-date" className="text-slate-400 text-[11px]">
              From
            </label>
            <input
              id="maint-start-date"
              type="date"
              value={startDateFilter}
              onChange={(e) => {
                setStartDateFilter(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-slate-950/80 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-sky-500"
            />
            <label htmlFor="maint-end-date" className="text-slate-400 text-[11px]">
              To
            </label>
            <input
              id="maint-end-date"
              type="date"
              value={endDateFilter}
              onChange={(e) => {
                setEndDateFilter(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-slate-950/80 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-sky-500"
            />
          </div>

          {/* Sort & Reset */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value);
                setPage(1);
              }}
              aria-label="Sort maintenance logs by"
              className="px-3 py-1.5 rounded-lg bg-slate-950/80 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-sky-500"
            >
              {SORT_FIELDS.map((field) => (
                <option key={field.value} value={field.value}>
                  Sort: {field.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleToggleSortOrder}
              aria-label={`Sort direction ${sortOrder === 'asc' ? 'ascending' : 'descending'}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-950/80 hover:bg-slate-800 border border-slate-800 text-xs text-slate-200 transition-colors"
            >
              <ArrowUpDown className="w-3.5 h-3.5 text-sky-400" />
              <span className="uppercase font-mono">{sortOrder}</span>
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Main Content Card */}
      <section className="rounded-2xl bg-slate-900/70 border border-slate-800 overflow-hidden">
        {/* Loading State */}
        {loading && (
          <div className="p-6 space-y-3" aria-busy="true" aria-label="Loading maintenance records">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div
                key={idx}
                className="h-12 rounded-xl bg-slate-800/50 animate-pulse"
              />
            ))}
          </div>
        )}

        {/* Error State */}
        {!loading && error && (
          <div className="p-8 flex flex-col items-center justify-center text-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-rose-500/10 border border-rose-500/25 flex items-center justify-center text-rose-400">
              {isUnauthorized ? (
                <ShieldAlert className="w-5 h-5" />
              ) : (
                <AlertCircle className="w-5 h-5" />
              )}
            </div>
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-white">
                {isUnauthorized
                  ? 'Access Restricted'
                  : 'Unable to Load Maintenance Records'}
              </h2>
              <p className="text-xs text-slate-400 max-w-md">
                {isUnauthorized
                  ? 'Your role does not permit viewing fleet maintenance logs.'
                  : error.message || 'An unexpected error occurred while fetching maintenance records.'}
              </p>
            </div>
            {!isUnauthorized && (
              <button
                type="button"
                onClick={handleRetry}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}

        {/* Empty / No Matching State */}
        {!loading && !error && maintenanceLogs.length === 0 && (
          <div className="p-10 flex flex-col items-center justify-center text-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-slate-800/80 border border-slate-700 flex items-center justify-center text-slate-400">
              <Wrench className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-slate-200">
                {hasSearchOrFilterCriteria
                  ? 'No Matching Maintenance Records'
                  : 'No Maintenance Work Orders'}
              </h2>
              <p className="text-xs text-slate-400 max-w-md">
                {hasSearchOrFilterCriteria
                  ? 'No maintenance records matched your current search or filter criteria.'
                  : 'Scheduled, active, and historical maintenance work orders will appear here once recorded.'}
              </p>
            </div>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Filters</span>
              </button>
            )}
          </div>
        )}

        {/* Desktop Table */}
        {!loading && !error && maintenanceLogs.length > 0 && (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <th scope="col" className="px-5 py-3.5">Ref</th>
                    <th scope="col" className="px-5 py-3.5">Vehicle</th>
                    <th scope="col" className="px-5 py-3.5">Service &amp; Description</th>
                    <th scope="col" className="px-5 py-3.5">Scheduled</th>
                    <th scope="col" className="px-5 py-3.5">Completed</th>
                    <th scope="col" className="px-5 py-3.5 text-right">Cost</th>
                    <th scope="col" className="px-5 py-3.5">Work Order Status</th>
                    <th scope="col" className="px-5 py-3.5 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-xs">
                  {maintenanceLogs.map((log) => (
                    <tr key={log._id} className="hover:bg-slate-800/40 transition-colors">
                      <td className="px-5 py-3.5 font-mono text-slate-400 whitespace-nowrap">
                        {formatReference(log._id)}
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        {log.vehicle ? (
                          <div className="space-y-1">
                            <div className="font-mono font-semibold text-white">
                              {log.vehicle.registrationNumber}
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                              <span>{log.vehicle.model}</span>
                              <span>·</span>
                              <StatusBadge status={log.vehicle.status} text={log.vehicle.status} size="xs" />
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-500">Unavailable</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 max-w-xs">
                        <div className="font-medium text-slate-100">{log.maintenanceType}</div>
                        <div className="text-[11px] text-slate-400 truncate mt-0.5">
                          {log.description}
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-slate-300 whitespace-nowrap">
                        {formatDate(log.startDate)}
                      </td>
                      <td className="px-5 py-3.5 text-slate-400 whitespace-nowrap">
                        {formatDate(log.completionDate)}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono whitespace-nowrap">
                        <div className="text-slate-100 font-semibold">
                          {typeof log.cost === 'number' && Number.isFinite(log.cost)
                            ? log.cost.toLocaleString()
                            : '—'}
                        </div>
                        <div className="text-[10px] text-slate-400 font-sans">
                          {getCostTag(log.status)}
                        </div>
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <StatusBadge status={log.status} text={log.status} />
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedLog(log)}
                          aria-label={`View maintenance details ${formatReference(log._id)}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-800/80">
              {maintenanceLogs.map((log) => (
                <div key={log._id} className="p-4 space-y-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-[11px] text-slate-400">
                        {formatReference(log._id)}
                      </span>
                      <p className="font-semibold text-white mt-0.5">{log.maintenanceType}</p>
                    </div>
                    <StatusBadge status={log.status} text={log.status} size="xs" />
                  </div>

                  <p className="text-slate-300 text-[11px] leading-relaxed">{log.description}</p>

                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div>
                      <span className="text-slate-500 block">Vehicle</span>
                      <span className="font-mono text-slate-200">
                        {log.vehicle ? `${log.vehicle.registrationNumber} (${log.vehicle.status})` : 'Unavailable'}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-slate-500 block">{getCostTag(log.status)} Cost</span>
                      <span className="font-mono font-semibold text-white">
                        {typeof log.cost === 'number' && Number.isFinite(log.cost)
                          ? log.cost.toLocaleString()
                          : '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Scheduled</span>
                      <span className="text-slate-300">{formatDate(log.startDate)}</span>
                    </div>
                    <div className="text-right">
                      <span className="text-slate-500 block">Completed</span>
                      <span className="text-slate-300">{formatDate(log.completionDate)}</span>
                    </div>
                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => setSelectedLog(log)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View Details</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Pagination Footer */}
            <div className="px-5 py-3.5 border-t border-slate-800 bg-slate-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-400">
              <span>
                Showing page <strong className="text-slate-200">{pagination.page}</strong> of{' '}
                <strong className="text-slate-200">{Math.max(1, pagination.totalPages)}</strong> ·{' '}
                <strong className="text-slate-200">{pagination.totalRecords}</strong> total records
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={!pagination.hasPrevPage}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-800 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPage((p) => p + 1)}
                  disabled={!pagination.hasNextPage}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-800 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Read-Only Details Modal */}
      <MaintenanceDetailsModal
        isOpen={Boolean(selectedLog)}
        initialLog={selectedLog}
        onClose={() => setSelectedLog(null)}
      />
    </div>
  );
};
