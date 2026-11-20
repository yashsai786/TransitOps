import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Fuel,
  Search,
  RefreshCw,
  RotateCcw,
  AlertCircle,
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  X,
  Plus,
  Pencil,
  Trash2,
  CheckCircle2
} from 'lucide-react';
import {
  getFuelLogs,
  deleteFuelLog,
  calculateCostPerLitre
} from '../services/fuelService.js';
import { getVehicles } from '../services/vehicleService.js';
import { getTrips } from '../services/tripService.js';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { PermissionGuard } from '../components/PermissionGuard.jsx';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';
import { FuelLogForm } from '../components/fuel/FuelLogForm.jsx';
import { useAuth } from '../hooks/useAuth.js';

const SORT_FIELDS = [
  { value: 'date', label: 'Purchase Date' },
  { value: 'cost', label: 'Total Cost' },
  { value: 'liters', label: 'Fuel Quantity' },
  { value: 'createdAt', label: 'Recently Recorded' }
];

const DEFAULT_PAGE_SIZE = 10;

const formatDate = (value) => {
  if (!value) {
    return '—';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
};

const formatInr = (amount) => {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) {
    return '—';
  }
  return `₹${amount.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
};

export const FuelPage = () => {
  const { hasPermission, hasAnyPermission } = useAuth();
  const canManageFuel = hasPermission('fuel:manage');
  const canReadVehicles = hasAnyPermission(['vehicles:read', 'vehicles:manage']);
  const canReadTrips = hasAnyPermission(['trips:read', 'trips:manage']);

  const [fuelLogs, setFuelLogs] = useState([]);
  const [vehicleOptions, setVehicleOptions] = useState([]);
  const [tripOptions, setTripOptions] = useState([]);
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
  const [vehicleFilter, setVehicleFilter] = useState('');
  const [tripFilter, setTripFilter] = useState('');
  const [startDateFilter, setStartDateFilter] = useState('');
  const [endDateFilter, setEndDateFilter] = useState('');
  const [sortBy, setSortBy] = useState('date');
  const [sortOrder, setSortOrder] = useState('desc');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingLog, setEditingLog] = useState(null);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState(null);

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
    getVehicles(
      { limit: 100, sortBy: 'registrationNumber', sortOrder: 'asc' },
      { signal: controller.signal }
    )
      .then((res) => setVehicleOptions(res.vehicles || []))
      .catch(() => {});

    return () => controller.abort();
  }, [canReadVehicles]);

  useEffect(() => {
    if (!canReadTrips) {
      return undefined;
    }

    const controller = new AbortController();
    getTrips(
      {
        ...(vehicleFilter ? { vehicleId: vehicleFilter } : {}),
        limit: 50,
        sortBy: 'createdAt',
        sortOrder: 'desc'
      },
      { signal: controller.signal }
    )
      .then((res) => setTripOptions(res.trips || []))
      .catch(() => {});

    return () => controller.abort();
  }, [canReadTrips, vehicleFilter]);

  const fetchFuelLogs = useCallback(async () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    const requestId = ++requestSequenceRef.current;

    setLoading(true);
    setError(null);

    try {
      const result = await getFuelLogs(
        {
          search: debouncedSearch,
          vehicleId: vehicleFilter,
          tripId: tripFilter,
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

      setFuelLogs(result.fuelLogs);
      setPagination(result.pagination);
    } catch (err) {
      if (err?.code === 'ERR_CANCELED' || controller.signal.aborted) {
        return;
      }
      if (requestId !== requestSequenceRef.current) {
        return;
      }
      setError(err);
      setFuelLogs([]);
    } finally {
      if (requestId === requestSequenceRef.current && !controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [
    debouncedSearch,
    vehicleFilter,
    tripFilter,
    startDateFilter,
    endDateFilter,
    sortBy,
    sortOrder,
    page
  ]);

  useEffect(() => {
    fetchFuelLogs();
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [fetchFuelLogs]);

  const currentPageTotals = useMemo(() => {
    let totalLiters = 0;
    let totalCostPaise = 0;

    for (const entry of fuelLogs) {
      if (typeof entry.liters === 'number' && Number.isFinite(entry.liters)) {
        totalLiters += entry.liters;
      }
      if (typeof entry.cost === 'number' && Number.isFinite(entry.cost)) {
        totalCostPaise += Math.round(entry.cost * 100);
      }
    }

    const totalCost = totalCostPaise / 100;
    const weightedAvgPerLitre = calculateCostPerLitre(totalCost, totalLiters);

    return {
      totalLiters: Number(totalLiters.toFixed(2)),
      totalCost,
      weightedAvgPerLitre
    };
  }, [fuelLogs]);

  const hasSearchOrFilterCriteria = Boolean(
    debouncedSearch || vehicleFilter || tripFilter || startDateFilter || endDateFilter
  );
  const hasActiveFilters = Boolean(
    searchInput ||
      vehicleFilter ||
      tripFilter ||
      startDateFilter ||
      endDateFilter ||
      sortBy !== 'date' ||
      sortOrder !== 'desc'
  );

  const handleResetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setVehicleFilter('');
    setTripFilter('');
    setStartDateFilter('');
    setEndDateFilter('');
    setSortBy('date');
    setSortOrder('desc');
    setPage(1);
  };

  const handleToggleSortOrder = () => {
    setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    setPage(1);
  };

  const handleOpenCreateForm = () => {
    if (!canManageFuel) {
      return;
    }
    setEditingLog(null);
    setIsFormOpen(true);
  };

  const handleOpenEditForm = (log) => {
    if (!canManageFuel) {
      return;
    }
    setEditingLog(log);
    setIsFormOpen(true);
  };

  const handleFormSuccess = (result) => {
    const isCreating = !editingLog;
    setIsFormOpen(false);
    setEditingLog(null);
    setSuccessMessage(
      result?.message ||
        (isCreating ? 'Fuel log recorded successfully.' : 'Fuel log updated successfully.')
    );
    if (isCreating && page !== 1) {
      setPage(1);
    } else {
      fetchFuelLogs();
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleteLoading) {
      return;
    }
    setDeleteLoading(true);
    setDeleteError(null);
    try {
      const result = await deleteFuelLog(deleteTarget._id);
      setDeleteTarget(null);
      setSuccessMessage(result?.message || 'Fuel log deleted successfully.');
      fetchFuelLogs();
    } catch (err) {
      setDeleteError(err?.message || 'Unable to delete fuel log.');
      if (err?.status === 409 || err?.status === 404) {
        fetchFuelLogs();
      }
    } finally {
      setDeleteLoading(false);
    }
  };

  const isUnauthorized = error?.status === 403;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-400">
              <Fuel className="w-5 h-5" />
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
              Fuel Tracking
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Record and audit actual fleet fuel purchases in INR across vehicles and optional trips.
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <button
            type="button"
            onClick={fetchFuelLogs}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-800 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-sky-400' : ''}`} />
            <span>Refresh</span>
          </button>

          <PermissionGuard permission="fuel:manage">
            <button
              type="button"
              onClick={handleOpenCreateForm}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white shadow-md shadow-sky-600/20 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Add Fuel Log</span>
            </button>
          </PermissionGuard>
        </div>
      </div>

      {successMessage && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 text-xs"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{successMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMessage(null)}
            aria-label="Dismiss notification"
            className="text-emerald-300 hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Current Page Summary Strip (explicitly scoped to current page) */}
      {!loading && !error && fuelLogs.length > 0 && (
        <section
          aria-label="Current page fuel summary"
          className="grid grid-cols-2 lg:grid-cols-4 gap-3"
        >
          <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3.5">
            <p className="text-[11px] text-slate-400">Matching Fuel Records</p>
            <p className="text-base font-bold font-mono text-white mt-1">
              {pagination.totalRecords.toLocaleString()}
            </p>
          </div>
          <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3.5">
            <p className="text-[11px] text-slate-400">Current Page Quantity</p>
            <p className="text-base font-bold font-mono text-white mt-1">
              {currentPageTotals.totalLiters.toLocaleString()} L
            </p>
          </div>
          <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3.5">
            <p className="text-[11px] text-slate-400">Current Page Spend</p>
            <p className="text-base font-bold font-mono text-white mt-1">
              {formatInr(currentPageTotals.totalCost)}
            </p>
          </div>
          <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3.5">
            <p className="text-[11px] text-slate-400">Page Weighted Avg / L</p>
            <p className="text-base font-bold font-mono text-sky-300 mt-1">
              {currentPageTotals.weightedAvgPerLitre !== null
                ? `₹${currentPageTotals.weightedAvgPerLitre.toFixed(2)} / L`
                : '—'}
            </p>
          </div>
        </section>
      )}

      {/* Search, Filters & Sorting */}
      <section
        aria-label="Fuel log filters"
        className="rounded-2xl bg-slate-900/70 border border-slate-800 p-4 space-y-3"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search vehicle reg or model..."
              aria-label="Search fuel logs by vehicle"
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

          <select
            value={vehicleFilter}
            onChange={(e) => {
              setVehicleFilter(e.target.value);
              setTripFilter('');
              setPage(1);
            }}
            disabled={!canReadVehicles}
            aria-label="Filter by vehicle"
            className="px-3 py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500 disabled:opacity-50"
          >
            <option value="">
              {canReadVehicles ? 'All Vehicles' : 'Vehicle filter unavailable'}
            </option>
            {vehicleOptions.map((v) => (
              <option key={v._id} value={v._id}>
                {v.registrationNumber} — {v.model}
              </option>
            ))}
          </select>

          <select
            value={tripFilter}
            onChange={(e) => {
              setTripFilter(e.target.value);
              setPage(1);
            }}
            disabled={!canReadTrips}
            aria-label="Filter by trip"
            className="px-3 py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500 disabled:opacity-50"
          >
            <option value="">
              {canReadTrips ? 'All Trips' : 'Trip filter unavailable'}
            </option>
            {tripOptions.map((t) => (
              <option key={t._id} value={t._id}>
                {t.source} → {t.destination} ({t.status})
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label htmlFor="fuel-start-date" className="text-slate-400 text-[11px]">
              From
            </label>
            <input
              id="fuel-start-date"
              type="date"
              value={startDateFilter}
              onChange={(e) => {
                setStartDateFilter(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-slate-950/80 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-sky-500"
            />
            <label htmlFor="fuel-end-date" className="text-slate-400 text-[11px]">
              To
            </label>
            <input
              id="fuel-end-date"
              type="date"
              value={endDateFilter}
              onChange={(e) => {
                setEndDateFilter(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-slate-950/80 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-sky-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value);
                setPage(1);
              }}
              aria-label="Sort fuel logs by"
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

      {/* Main Content */}
      <section className="rounded-2xl bg-slate-900/70 border border-slate-800 overflow-hidden">
        {loading && (
          <div className="p-6 space-y-3" aria-busy="true" aria-label="Loading fuel logs">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="h-12 rounded-xl bg-slate-800/50 animate-pulse" />
            ))}
          </div>
        )}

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
                {isUnauthorized ? 'Access Restricted' : 'Unable to Load Fuel Logs'}
              </h2>
              <p className="text-xs text-slate-400 max-w-md">
                {isUnauthorized
                  ? 'Your role does not permit viewing fleet fuel purchase logs.'
                  : error.message || 'An unexpected error occurred while fetching fuel logs.'}
              </p>
            </div>
            {!isUnauthorized && (
              <button
                type="button"
                onClick={fetchFuelLogs}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}

        {!loading && !error && fuelLogs.length === 0 && (
          <div className="p-10 flex flex-col items-center justify-center text-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-slate-800/80 border border-slate-700 flex items-center justify-center text-slate-400">
              <Fuel className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-slate-200">
                {hasSearchOrFilterCriteria ? 'No Matching Fuel Logs' : 'No Fuel Purchases Recorded'}
              </h2>
              <p className="text-xs text-slate-400 max-w-md">
                {hasSearchOrFilterCriteria
                  ? 'No fuel purchase records matched your current filters.'
                  : 'Fuel purchase logs will appear here once recorded.'}
              </p>
            </div>
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Filters</span>
              </button>
            ) : (
              <PermissionGuard permission="fuel:manage">
                <button
                  type="button"
                  onClick={handleOpenCreateForm}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Record First Fuel Log</span>
                </button>
              </PermissionGuard>
            )}
          </div>
        )}

        {!loading && !error && fuelLogs.length > 0 && (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <th scope="col" className="px-5 py-3.5">Purchase Date</th>
                    <th scope="col" className="px-5 py-3.5">Vehicle</th>
                    <th scope="col" className="px-5 py-3.5">Associated Trip</th>
                    <th scope="col" className="px-5 py-3.5 text-right">Quantity</th>
                    <th scope="col" className="px-5 py-3.5 text-right">Total Cost</th>
                    <th scope="col" className="px-5 py-3.5 text-right">Cost / Litre</th>
                    {canManageFuel && (
                      <th scope="col" className="px-5 py-3.5 text-right">Actions</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-xs">
                  {fuelLogs.map((log) => {
                    const costPerLitre = calculateCostPerLitre(log.cost, log.liters);
                    return (
                      <tr key={log._id} className="hover:bg-slate-800/40 transition-colors">
                        <td className="px-5 py-3.5 text-slate-300 whitespace-nowrap">
                          {formatDate(log.date)}
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          {log.vehicle ? (
                            <div>
                              <div className="font-mono font-semibold text-white">
                                {log.vehicle.registrationNumber}
                              </div>
                              <div className="text-[11px] text-slate-400">
                                {log.vehicle.model}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-500">Unavailable</span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 max-w-xs">
                          {log.trip ? (
                            <div className="space-y-1">
                              <div className="text-slate-200 truncate">
                                {log.trip.source} → {log.trip.destination}
                              </div>
                              <StatusBadge status={log.trip.status} text={log.trip.status} size="xs" />
                            </div>
                          ) : (
                            <span className="text-slate-500">Standalone Purchase</span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono text-slate-200 whitespace-nowrap">
                          {typeof log.liters === 'number' ? `${log.liters.toLocaleString()} L` : '—'}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono font-semibold text-white whitespace-nowrap">
                          {formatInr(log.cost)}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono text-sky-300 whitespace-nowrap">
                          {costPerLitre !== null ? `₹${costPerLitre.toFixed(2)} / L` : '—'}
                        </td>
                        {canManageFuel && (
                          <td className="px-5 py-3.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenEditForm(log)}
                                aria-label="Edit fuel log"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setDeleteError(null);
                                  setDeleteTarget(log);
                                }}
                                aria-label="Delete fuel log"
                                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-rose-500/20 text-slate-300 hover:text-rose-300 border border-slate-700 transition-colors"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-800/80">
              {fuelLogs.map((log) => {
                const costPerLitre = calculateCostPerLitre(log.cost, log.liters);
                return (
                  <div key={log._id} className="p-4 space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono font-semibold text-white">
                          {log.vehicle?.registrationNumber || 'Vehicle Unavailable'}
                        </p>
                        <p className="text-[11px] text-slate-400">{log.vehicle?.model || '—'}</p>
                      </div>
                      <span className="text-[11px] text-slate-400">{formatDate(log.date)}</span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-[11px]">
                      <div>
                        <span className="text-slate-500 block">Quantity</span>
                        <span className="font-mono text-slate-200">
                          {typeof log.liters === 'number' ? `${log.liters.toLocaleString()} L` : '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Total Cost</span>
                        <span className="font-mono font-semibold text-white">
                          {formatInr(log.cost)}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-slate-500 block">Cost / L</span>
                        <span className="font-mono text-sky-300">
                          {costPerLitre !== null ? `₹${costPerLitre.toFixed(2)}` : '—'}
                        </span>
                      </div>
                    </div>

                    {log.trip && (
                      <p className="text-[11px] text-slate-400 truncate">
                        Trip: {log.trip.source} → {log.trip.destination} ({log.trip.status})
                      </p>
                    )}

                    {canManageFuel && (
                      <div className="flex justify-end gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => handleOpenEditForm(log)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError(null);
                            setDeleteTarget(log);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-rose-500/20 text-slate-300 hover:text-rose-300 border border-slate-700"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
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

      <FuelLogForm
        isOpen={isFormOpen}
        initialLog={editingLog}
        onClose={() => {
          setIsFormOpen(false);
          setEditingLog(null);
        }}
        onSuccess={handleFormSuccess}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete Fuel Purchase Log"
        description={
          deleteTarget
            ? `Permanently delete the fuel log of ${deleteTarget.liters} L (${formatInr(
                deleteTarget.cost
              )}) for ${deleteTarget.vehicle?.registrationNumber || 'this vehicle'}?`
            : ''
        }
        warningNote="Deleting this fuel log will not delete or alter any associated vehicle or trip records."
        confirmLabel="Delete Fuel Log"
        confirmVariant="danger"
        isLoading={deleteLoading}
        error={deleteError}
        onConfirm={handleConfirmDelete}
        onClose={() => {
          if (!deleteLoading) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
      />
    </div>
  );
};
