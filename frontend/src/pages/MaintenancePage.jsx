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
  Eye,
  Plus,
  Pencil,
  Play,
  CheckCircle2,
  Ban,
  Trash2
} from 'lucide-react';
import {
  getMaintenanceLogs,
  deleteMaintenanceLog,
  startMaintenance
} from '../services/maintenanceService.js';
import { getVehicles } from '../services/vehicleService.js';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { PermissionGuard } from '../components/PermissionGuard.jsx';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';
import { MaintenanceDetailsModal } from '../components/maintenance/MaintenanceDetailsModal.jsx';
import { MaintenanceForm } from '../components/maintenance/MaintenanceForm.jsx';
import { CompleteMaintenanceForm } from '../components/maintenance/CompleteMaintenanceForm.jsx';
import { CancelMaintenanceDialog } from '../components/maintenance/CancelMaintenanceDialog.jsx';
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
  const { hasPermission, hasAnyPermission } = useAuth();
  const canReadVehicles = hasAnyPermission(['vehicles:read', 'vehicles:manage']);
  const canManageMaintenance = hasPermission('maintenance:manage');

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
  const [successMessage, setSuccessMessage] = useState(null);
  const [selectedLog, setSelectedLog] = useState(null);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingLog, setEditingLog] = useState(null);

  const [startTarget, setStartTarget] = useState(null);
  const [startLoading, setStartLoading] = useState(false);
  const [startError, setStartError] = useState(null);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState(null);

  const [completeTarget, setCompleteTarget] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);

  const [vehicleRefreshNonce, setVehicleRefreshNonce] = useState(0);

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
  }, [canReadVehicles, vehicleRefreshNonce]);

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

  const refreshMaintenanceAndVehicles = () => {
    fetchMaintenanceLogs();
    setVehicleRefreshNonce((n) => n + 1);
  };

  const handleOpenCreateForm = () => {
    if (!canManageMaintenance) {
      return;
    }
    setEditingLog(null);
    setIsFormOpen(true);
  };

  const handleOpenEditForm = (log) => {
    if (!canManageMaintenance || log?.status !== 'Scheduled') {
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
        (isCreating
          ? 'Scheduled maintenance record created successfully.'
          : 'Maintenance record updated successfully.')
    );
    if (isCreating && page !== 1) {
      setPage(1);
    } else {
      fetchMaintenanceLogs();
    }
  };

  const handleConfirmStart = async () => {
    if (!startTarget || startLoading) {
      return;
    }
    setStartLoading(true);
    setStartError(null);
    try {
      const result = await startMaintenance(startTarget._id);
      setStartTarget(null);
      setSuccessMessage(
        result?.message || 'Maintenance started and vehicle marked In Shop.'
      );
      refreshMaintenanceAndVehicles();
    } catch (err) {
      setStartError(err?.message || 'Unable to start maintenance work order.');
      if (err?.status === 409 || err?.status === 404) {
        refreshMaintenanceAndVehicles();
      }
    } finally {
      setStartLoading(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleteLoading) {
      return;
    }
    setDeleteLoading(true);
    setDeleteError(null);
    try {
      const result = await deleteMaintenanceLog(deleteTarget._id);
      setDeleteTarget(null);
      setSuccessMessage(
        result?.message || 'Maintenance record deleted successfully.'
      );
      fetchMaintenanceLogs();
    } catch (err) {
      setDeleteError(err?.message || 'Unable to delete maintenance record.');
      if (err?.status === 409 || err?.status === 404) {
        fetchMaintenanceLogs();
      }
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleCompleteSuccess = (result) => {
    setCompleteTarget(null);
    setSuccessMessage(
      result?.message || 'Maintenance completed and vehicle released to Available.'
    );
    refreshMaintenanceAndVehicles();
  };

  const handleCancelSuccess = (result) => {
    setCancelTarget(null);
    setSuccessMessage(
      result?.message || 'Maintenance record cancelled successfully.'
    );
    refreshMaintenanceAndVehicles();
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

          <PermissionGuard permission="maintenance:manage">
            <button
              type="button"
              onClick={handleOpenCreateForm}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white shadow-md shadow-sky-600/20 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Create Work Order</span>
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
                    <th scope="col" className="px-5 py-3.5 text-right">Actions</th>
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
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedLog(log)}
                            aria-label={`View maintenance details ${formatReference(log._id)}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>

                          {canManageMaintenance && log.status === 'Scheduled' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleOpenEditForm(log)}
                                aria-label={`Edit work order ${formatReference(log._id)}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>Edit</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setStartError(null);
                                  setStartTarget(log);
                                }}
                                aria-label={`Start maintenance ${formatReference(log._id)}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 transition-colors"
                              >
                                <Play className="w-3 h-3" />
                                <span>Start</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => setCancelTarget(log)}
                                aria-label={`Cancel maintenance ${formatReference(log._id)}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 transition-colors"
                              >
                                <Ban className="w-3 h-3" />
                                <span>Cancel</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setDeleteError(null);
                                  setDeleteTarget(log);
                                }}
                                aria-label={`Delete work order ${formatReference(log._id)}`}
                                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-rose-500/20 text-slate-300 hover:text-rose-300 border border-slate-700 transition-colors"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </>
                          )}

                          {canManageMaintenance && log.status === 'In Progress' && (
                            <>
                              <button
                                type="button"
                                onClick={() => setCompleteTarget(log)}
                                aria-label={`Complete maintenance ${formatReference(log._id)}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 transition-colors"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Complete</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => setCancelTarget(log)}
                                aria-label={`Cancel active maintenance ${formatReference(log._id)}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 transition-colors"
                              >
                                <Ban className="w-3 h-3" />
                                <span>Cancel</span>
                              </button>
                            </>
                          )}
                        </div>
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

                  <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setSelectedLog(log)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View</span>
                    </button>

                    {canManageMaintenance && log.status === 'Scheduled' && (
                      <>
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
                            setStartError(null);
                            setStartTarget(log);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30"
                        >
                          <Play className="w-3 h-3" />
                          <span>Start</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setCancelTarget(log)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30"
                        >
                          <Ban className="w-3 h-3" />
                          <span>Cancel</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError(null);
                            setDeleteTarget(log);
                          }}
                          aria-label={`Delete work order ${formatReference(log._id)}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-rose-500/20 text-slate-300 hover:text-rose-300 border border-slate-700"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </>
                    )}

                    {canManageMaintenance && log.status === 'In Progress' && (
                      <>
                        <button
                          type="button"
                          onClick={() => setCompleteTarget(log)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Complete</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setCancelTarget(log)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30"
                        >
                          <Ban className="w-3 h-3" />
                          <span>Cancel</span>
                        </button>
                      </>
                    )}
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

      {/* Create / Edit Scheduled Work Order Modal */}
      <MaintenanceForm
        isOpen={isFormOpen}
        initialLog={editingLog}
        onClose={() => {
          setIsFormOpen(false);
          setEditingLog(null);
        }}
        onSuccess={handleFormSuccess}
      />

      {/* Start Maintenance Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(startTarget)}
        title="Start Maintenance Work Order"
        description={
          startTarget
            ? `Start "${startTarget.maintenanceType}" for ${
                startTarget.vehicle?.registrationNumber || 'assigned vehicle'
              } (Scheduled: ${formatDate(startTarget.startDate)}, Current vehicle status: ${
                startTarget.vehicle?.status || 'Unknown'
              })?`
            : ''
        }
        warningNote="Starting maintenance will mark the vehicle In Shop and prevent trip dispatch until maintenance is completed or safely cancelled."
        confirmLabel="Start Maintenance"
        confirmVariant="warning"
        isLoading={startLoading}
        error={startError}
        onConfirm={handleConfirmStart}
        onClose={() => {
          if (!startLoading) {
            setStartTarget(null);
            setStartError(null);
          }
        }}
      />

      {/* Complete In-Progress Maintenance Modal */}
      <CompleteMaintenanceForm
        isOpen={Boolean(completeTarget)}
        maintenanceLog={completeTarget}
        onClose={() => setCompleteTarget(null)}
        onSuccess={handleCompleteSuccess}
        onConflictRefresh={refreshMaintenanceAndVehicles}
      />

      {/* Cancel Maintenance Dialog */}
      <CancelMaintenanceDialog
        isOpen={Boolean(cancelTarget)}
        maintenanceLog={cancelTarget}
        onClose={() => setCancelTarget(null)}
        onSuccess={handleCancelSuccess}
        onConflictRefresh={refreshMaintenanceAndVehicles}
      />

      {/* Delete Unused Scheduled Work Order Confirmation */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete Scheduled Work Order"
        description={
          deleteTarget
            ? `Permanently delete the Scheduled "${deleteTarget.maintenanceType}" work order for ${
                deleteTarget.vehicle?.registrationNumber || 'this vehicle'
              }?`
            : ''
        }
        warningNote="Permanent deletion cannot be undone. Only unused Scheduled records can be deleted."
        confirmLabel="Delete Work Order"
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
