import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Truck,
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
  CheckCircle2,
  Archive,
  Trash2
} from 'lucide-react';
import {
  getVehicles,
  retireVehicle,
  deleteVehicle
} from '../services/vehicleService.js';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { PermissionGuard } from '../components/PermissionGuard.jsx';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';
import { VehicleForm } from '../components/vehicles/VehicleForm.jsx';
import { useAuth } from '../hooks/useAuth.js';

const VEHICLE_TYPES = [
  'Truck',
  'Van',
  'Bus',
  'Trailer',
  'Semi-Trailer',
  'Tanker',
  'Pickup'
];

const VEHICLE_STATUSES = [
  'Available',
  'On Trip',
  'In Shop',
  'Retired'
];

const SORT_FIELDS = [
  { value: 'createdAt', label: 'Recently Added' },
  { value: 'updatedAt', label: 'Last Updated' },
  { value: 'registrationNumber', label: 'Registration No.' },
  { value: 'model', label: 'Model' },
  { value: 'maxLoadCapacity', label: 'Load Capacity' },
  { value: 'odometer', label: 'Odometer' },
  { value: 'acquisitionCost', label: 'Acquisition Cost' }
];

const DEFAULT_PAGE_SIZE = 10;

const formatNumericValue = (value) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '—';
  }
  return value.toLocaleString();
};

export const VehiclesPage = () => {
  const { hasPermission } = useAuth();
  const canManageVehicles = hasPermission('vehicles:manage');

  const [vehicles, setVehicles] = useState([]);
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
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState('desc');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState(null);

  const [retireTarget, setRetireTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState(null);

  const requestSequenceRef = useRef(0);
  const abortControllerRef = useRef(null);
  const isInitialSearchRef = useRef(true);

  // Debounce search input without triggering extra reset on initial mount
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

  const fetchVehicles = useCallback(async () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    const requestId = ++requestSequenceRef.current;

    setLoading(true);
    setError(null);

    try {
      const result = await getVehicles(
        {
          search: debouncedSearch,
          type: typeFilter,
          status: statusFilter,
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

      setVehicles(result.vehicles);
      setPagination(result.pagination);
    } catch (err) {
      if (err?.code === 'ERR_CANCELED' || controller.signal.aborted) {
        return;
      }
      if (requestId !== requestSequenceRef.current) {
        return;
      }
      setError(err);
      setVehicles([]);
    } finally {
      if (requestId === requestSequenceRef.current && !controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [debouncedSearch, typeFilter, statusFilter, sortBy, sortOrder, page]);

  useEffect(() => {
    fetchVehicles();

    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [fetchVehicles]);

  const handleOpenCreateForm = () => {
    if (!canManageVehicles) {
      return;
    }
    setEditingVehicle(null);
    setIsFormOpen(true);
  };

  const handleOpenEditForm = (vehicle) => {
    if (!canManageVehicles || vehicle?.status === 'On Trip') {
      return;
    }
    setEditingVehicle(vehicle);
    setIsFormOpen(true);
  };

  const handleCloseForm = () => {
    setIsFormOpen(false);
    setEditingVehicle(null);
  };

  const handleFormSuccess = (result) => {
    const isCreating = !editingVehicle;
    setIsFormOpen(false);
    setEditingVehicle(null);
    setSuccessMessage(
      result?.message ||
        (isCreating ? 'Vehicle registered successfully.' : 'Vehicle updated successfully.')
    );

    if (isCreating && page !== 1) {
      setPage(1);
    } else {
      fetchVehicles();
    }
  };

  const handleOpenRetireDialog = (vehicle) => {
    if (!canManageVehicles || vehicle?.status !== 'Available') {
      return;
    }
    setActionError(null);
    setRetireTarget(vehicle);
  };

  const handleOpenDeleteDialog = (vehicle) => {
    if (!canManageVehicles || vehicle?.status === 'On Trip' || vehicle?.status === 'In Shop') {
      return;
    }
    setActionError(null);
    setDeleteTarget(vehicle);
  };

  const handleConfirmRetire = async () => {
    if (!retireTarget || actionLoading) {
      return;
    }
    setActionLoading(true);
    setActionError(null);

    try {
      const result = await retireVehicle(retireTarget._id);
      setRetireTarget(null);
      setSuccessMessage(result?.message || 'Vehicle retired successfully.');
      fetchVehicles();
    } catch (err) {
      setActionError(
        err?.message || 'Unable to retire vehicle. Please verify its current operational status.'
      );
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || actionLoading) {
      return;
    }
    setActionLoading(true);
    setActionError(null);

    try {
      const result = await deleteVehicle(deleteTarget._id);
      setDeleteTarget(null);
      setSuccessMessage(result?.message || 'Vehicle deleted successfully.');
      if (vehicles.length === 1 && page > 1) {
        setPage((p) => Math.max(1, p - 1));
      } else {
        fetchVehicles();
      }
    } catch (err) {
      setActionError(
        err?.message || 'Unable to delete vehicle. Existing operational records may reference this asset.'
      );
    } finally {
      setActionLoading(false);
    }
  };

  const handleTypeChange = (event) => {
    setTypeFilter(event.target.value);
    setPage(1);
  };

  const handleStatusChange = (event) => {
    setStatusFilter(event.target.value);
    setPage(1);
  };

  const handleSortByChange = (event) => {
    setSortBy(event.target.value);
    setPage(1);
  };

  const handleToggleSortOrder = () => {
    setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    setPage(1);
  };

  const handleResetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setTypeFilter('');
    setStatusFilter('');
    setSortBy('createdAt');
    setSortOrder('desc');
    setPage(1);
  };

  const hasActiveFilters = Boolean(
    debouncedSearch ||
    searchInput.trim() ||
    typeFilter ||
    statusFilter ||
    sortBy !== 'createdAt' ||
    sortOrder !== 'desc'
  );

  const hasSearchOrFilterCriteria = Boolean(debouncedSearch || typeFilter || statusFilter);

  const startRecord =
    pagination.totalRecords === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const endRecord = Math.min(
    pagination.page * pagination.limit,
    pagination.totalRecords
  );

  const isUnauthorizedError = error?.status === 403;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Vehicle Registry</h1>
          <p className="text-xs text-slate-400 mt-1">
            Monitor registered fleet assets, load capacities, odometer readings, and operational readiness.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={fetchVehicles}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-800 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-slate-400 ${loading ? 'animate-spin text-sky-400' : ''}`} />
            <span>{loading ? 'Refreshing...' : 'Refresh'}</span>
          </button>

          <PermissionGuard permission="vehicles:manage">
            <button
              type="button"
              onClick={handleOpenCreateForm}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-500 text-white shadow-sm shadow-sky-600/25 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Vehicle</span>
            </button>
          </PermissionGuard>
        </div>
      </header>

      {/* Success Feedback Banner */}
      {successMessage && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-200 text-xs"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{successMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMessage(null)}
            aria-label="Dismiss notification"
            className="p-1 rounded hover:bg-emerald-500/20 text-emerald-300 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Search, Filter & Sort Controls */}
      <section
        aria-label="Vehicle search and filters"
        className="rounded-xl bg-slate-900/80 border border-slate-800 p-4 space-y-3"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          {/* Search Input */}
          <div className="lg:col-span-4 relative">
            <label htmlFor="vehicle-search" className="sr-only">
              Search by registration number or model
            </label>
            <div className="pointer-events-none absolute inset-y-0 left-0 pl-3 flex items-center text-slate-500">
              <Search className="w-4 h-4" />
            </div>
            <input
              id="vehicle-search"
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search registration or model..."
              maxLength={100}
              className="w-full pl-9 pr-8 py-2 rounded-lg bg-slate-950/80 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                aria-label="Clear search"
                className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-slate-400 hover:text-slate-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Type Filter */}
          <div className="lg:col-span-2">
            <label htmlFor="vehicle-type-filter" className="sr-only">
              Filter by vehicle type
            </label>
            <select
              id="vehicle-type-filter"
              value={typeFilter}
              onChange={handleTypeChange}
              className="w-full px-3 py-2 rounded-lg bg-slate-950/80 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
            >
              <option value="">All Types</option>
              {VEHICLE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </div>

          {/* Status Filter */}
          <div className="lg:col-span-2">
            <label htmlFor="vehicle-status-filter" className="sr-only">
              Filter by vehicle status
            </label>
            <select
              id="vehicle-status-filter"
              value={statusFilter}
              onChange={handleStatusChange}
              className="w-full px-3 py-2 rounded-lg bg-slate-950/80 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
            >
              <option value="">All Statuses</option>
              {VEHICLE_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </div>

          {/* Sort By & Direction */}
          <div className="lg:col-span-3 flex items-center gap-2">
            <label htmlFor="vehicle-sort-by" className="sr-only">
              Sort vehicles by
            </label>
            <select
              id="vehicle-sort-by"
              value={sortBy}
              onChange={handleSortByChange}
              className="flex-1 px-3 py-2 rounded-lg bg-slate-950/80 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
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
              title={`Sort order: ${sortOrder === 'desc' ? 'Descending' : 'Ascending'}`}
              aria-label={`Toggle sort order, currently ${sortOrder === 'desc' ? 'descending' : 'ascending'}`}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg bg-slate-950/80 border border-slate-800 text-xs text-slate-300 hover:text-white hover:border-slate-700 transition-colors shrink-0"
            >
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
              <span className="uppercase font-mono text-[11px]">{sortOrder}</span>
            </button>
          </div>

          {/* Reset Filters */}
          <div className="lg:col-span-1 flex justify-end">
            <button
              type="button"
              onClick={handleResetFilters}
              disabled={!hasActiveFilters}
              title="Reset filters"
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-950/60 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="lg:hidden">Reset Filters</span>
            </button>
          </div>
        </div>
      </section>

      {/* Main Content Container */}
      <section className="rounded-xl bg-slate-900/80 border border-slate-800 overflow-hidden shadow-sm">
        {/* Error State */}
        {error && !loading && (
          <div className="p-8 flex flex-col items-center justify-center text-center space-y-4">
            <div
              className={`w-12 h-12 rounded-2xl border flex items-center justify-center ${
                isUnauthorizedError
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
              }`}
            >
              {isUnauthorizedError ? (
                <ShieldAlert className="w-6 h-6" />
              ) : (
                <AlertCircle className="w-6 h-6" />
              )}
            </div>
            <div className="space-y-1.5">
              <h2 className="text-sm font-semibold text-white">
                {isUnauthorizedError
                  ? 'Access Restricted'
                  : 'Unable to Load Vehicle Registry'}
              </h2>
              <p className="text-xs text-slate-400 max-w-md leading-relaxed">
                {isUnauthorizedError
                  ? 'Your current role does not have permission to view vehicle records.'
                  : 'We could not retrieve vehicle records from the server. Please check your connection and try again.'}
              </p>
            </div>
            {!isUnauthorizedError && (
              <button
                type="button"
                onClick={fetchVehicles}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}

        {/* Loading Skeleton */}
        {loading && (
          <div className="p-5 space-y-3" role="status" aria-label="Loading vehicles">
            <div className="h-9 rounded-lg bg-slate-800/70 animate-pulse" />
            {Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="h-12 rounded-lg bg-slate-800/40 animate-pulse" />
            ))}
          </div>
        )}

        {/* Empty or No Matching Results State */}
        {!loading && !error && vehicles.length === 0 && (
          <div className="p-12 flex flex-col items-center justify-center text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-slate-800/80 border border-slate-700/60 text-slate-400 flex items-center justify-center">
              <Truck className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-sm font-semibold text-slate-200">
                {hasSearchOrFilterCriteria
                  ? 'No Matching Vehicles Found'
                  : 'No Vehicles Registered'}
              </h2>
              <p className="text-xs text-slate-400 max-w-md leading-relaxed">
                {hasSearchOrFilterCriteria
                  ? 'No registered vehicles matched your active search or filter criteria. Adjust or reset filters to view all available assets.'
                  : 'Registered fleet vehicles will appear here once added to the system.'}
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
              <PermissionGuard permission="vehicles:manage">
                <button
                  type="button"
                  onClick={handleOpenCreateForm}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Register First Vehicle</span>
                </button>
              </PermissionGuard>
            )}
          </div>
        )}

        {/* Vehicle Records Table & Mobile Cards */}
        {!loading && !error && vehicles.length > 0 && (
          <>
            {/* Desktop / Tablet Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <th scope="col" className="px-5 py-3.5">Registration Number</th>
                    <th scope="col" className="px-5 py-3.5">Model</th>
                    <th scope="col" className="px-5 py-3.5">Type</th>
                    <th scope="col" className="px-5 py-3.5 text-right">Max Load Capacity</th>
                    <th scope="col" className="px-5 py-3.5 text-right">Odometer</th>
                    <th scope="col" className="px-5 py-3.5 text-right">Acquisition Cost</th>
                    <th scope="col" className="px-5 py-3.5">Status</th>
                    {canManageVehicles && (
                      <th scope="col" className="px-5 py-3.5 text-right">Actions</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-xs">
                  {vehicles.map((vehicle) => {
                    const isOnTrip = vehicle.status === 'On Trip';
                    return (
                      <tr
                        key={vehicle._id}
                        className="hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="px-5 py-3.5 font-mono font-semibold text-white whitespace-nowrap">
                          {vehicle.registrationNumber}
                        </td>
                        <td className="px-5 py-3.5 text-slate-200 font-medium">
                          {vehicle.model}
                        </td>
                        <td className="px-5 py-3.5 text-slate-300 whitespace-nowrap">
                          {vehicle.type}
                        </td>
                        <td className="px-5 py-3.5 text-slate-300 text-right font-mono whitespace-nowrap">
                          {formatNumericValue(vehicle.maxLoadCapacity)} kg
                        </td>
                        <td className="px-5 py-3.5 text-slate-300 text-right font-mono whitespace-nowrap">
                          {formatNumericValue(vehicle.odometer)} km
                        </td>
                        <td className="px-5 py-3.5 text-slate-300 text-right font-mono whitespace-nowrap">
                          {formatNumericValue(vehicle.acquisitionCost)}
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <StatusBadge status={vehicle.status} text={vehicle.status} />
                        </td>
                        {canManageVehicles && (
                          <td className="px-5 py-3.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenEditForm(vehicle)}
                                disabled={isOnTrip}
                                title={
                                  isOnTrip
                                    ? 'Cannot edit vehicle while On Trip'
                                    : `Edit ${vehicle.registrationNumber}`
                                }
                                aria-label={`Edit ${vehicle.registrationNumber}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>Edit</span>
                              </button>

                              {vehicle.status !== 'Retired' && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenRetireDialog(vehicle)}
                                  disabled={vehicle.status !== 'Available'}
                                  title={
                                    vehicle.status === 'Available'
                                      ? `Retire ${vehicle.registrationNumber}`
                                      : `Cannot retire vehicle while ${vehicle.status}`
                                  }
                                  aria-label={`Retire ${vehicle.registrationNumber}`}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/25 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                  <Archive className="w-3 h-3" />
                                  <span>Retire</span>
                                </button>
                              )}

                              {vehicle.status !== 'On Trip' && vehicle.status !== 'In Shop' && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenDeleteDialog(vehicle)}
                                  title={`Delete ${vehicle.registrationNumber}`}
                                  aria-label={`Delete ${vehicle.registrationNumber}`}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/25 transition-colors"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Delete</span>
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card Presentation */}
            <div className="md:hidden divide-y divide-slate-800/80">
              {vehicles.map((vehicle) => {
                const isOnTrip = vehicle.status === 'On Trip';
                return (
                  <article key={vehicle._id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-mono text-sm font-semibold text-white">
                          {vehicle.registrationNumber}
                        </p>
                        <p className="text-xs text-slate-300 mt-0.5">
                          {vehicle.model} &middot; {vehicle.type}
                        </p>
                      </div>
                      <StatusBadge status={vehicle.status} text={vehicle.status} size="xs" />
                    </div>

                    <dl className="grid grid-cols-3 gap-2 pt-1 text-[11px]">
                      <div className="rounded-lg bg-slate-950/60 border border-slate-800/80 p-2">
                        <dt className="text-slate-500">Capacity</dt>
                        <dd className="text-slate-200 font-mono mt-0.5">
                          {formatNumericValue(vehicle.maxLoadCapacity)} kg
                        </dd>
                      </div>
                      <div className="rounded-lg bg-slate-950/60 border border-slate-800/80 p-2">
                        <dt className="text-slate-500">Odometer</dt>
                        <dd className="text-slate-200 font-mono mt-0.5">
                          {formatNumericValue(vehicle.odometer)} km
                        </dd>
                      </div>
                      <div className="rounded-lg bg-slate-950/60 border border-slate-800/80 p-2">
                        <dt className="text-slate-500">Acq. Cost</dt>
                        <dd className="text-slate-200 font-mono mt-0.5">
                          {formatNumericValue(vehicle.acquisitionCost)}
                        </dd>
                      </div>
                    </dl>

                    <PermissionGuard permission="vehicles:manage">
                      <div className="pt-1 flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => handleOpenEditForm(vehicle)}
                          disabled={isOnTrip}
                          title={
                            isOnTrip
                              ? 'Cannot edit vehicle while On Trip'
                              : `Edit ${vehicle.registrationNumber}`
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>{isOnTrip ? 'Locked (On Trip)' : 'Edit'}</span>
                        </button>

                        {vehicle.status !== 'Retired' && (
                          <button
                            type="button"
                            onClick={() => handleOpenRetireDialog(vehicle)}
                            disabled={vehicle.status !== 'Available'}
                            title={
                              vehicle.status === 'Available'
                                ? `Retire ${vehicle.registrationNumber}`
                                : `Cannot retire vehicle while ${vehicle.status}`
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/25 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <Archive className="w-3 h-3" />
                            <span>Retire</span>
                          </button>
                        )}

                        {vehicle.status !== 'On Trip' && vehicle.status !== 'In Shop' && (
                          <button
                            type="button"
                            onClick={() => handleOpenDeleteDialog(vehicle)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/25 transition-colors"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    </PermissionGuard>
                  </article>
                );
              })}
            </div>

            {/* Pagination Footer */}
            <div className="px-5 py-3.5 border-t border-slate-800 bg-slate-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-400">
              <p>
                Showing <span className="font-medium text-slate-200">{startRecord}</span>–
                <span className="font-medium text-slate-200">{endRecord}</span> of{' '}
                <span className="font-medium text-slate-200">{pagination.totalRecords}</span> vehicles
              </p>

              <div className="flex items-center gap-2 self-end sm:self-auto">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={!pagination.hasPrevPage || loading}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>

                <span className="px-2 text-xs text-slate-300 font-medium">
                  Page {pagination.page} of {Math.max(1, pagination.totalPages)}
                </span>

                <button
                  type="button"
                  onClick={() => setPage((p) => p + 1)}
                  disabled={!pagination.hasNextPage || loading}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Reusable Create / Edit Vehicle Modal */}
      <PermissionGuard permission="vehicles:manage">
        <VehicleForm
          isOpen={isFormOpen}
          initialVehicle={editingVehicle}
          onClose={handleCloseForm}
          onSuccess={handleFormSuccess}
        />

        {/* Retirement Confirmation Dialog */}
        <ConfirmDialog
          isOpen={Boolean(retireTarget)}
          title="Retire Vehicle"
          description={
            retireTarget
              ? `Are you sure you want to retire ${retireTarget.registrationNumber} (${retireTarget.model})?`
              : ''
          }
          warningNote="Retiring marks this asset as Retired and excludes it from future trip dispatches while preserving all historical operational and financial records."
          confirmLabel={actionLoading ? 'Retiring...' : 'Confirm Retirement'}
          confirmVariant="amber"
          isLoading={actionLoading}
          error={actionError}
          onConfirm={handleConfirmRetire}
          onClose={() => {
            if (!actionLoading) {
              setRetireTarget(null);
              setActionError(null);
            }
          }}
        />

        {/* Permanent Deletion Confirmation Dialog */}
        <ConfirmDialog
          isOpen={Boolean(deleteTarget)}
          title="Delete Vehicle Permanently"
          description={
            deleteTarget
              ? `Are you sure you want to permanently delete ${deleteTarget.registrationNumber} (${deleteTarget.model}) from the registry?`
              : ''
          }
          warningNote="This action permanently removes the vehicle record and cannot be undone. Deletion is blocked automatically if any trips, maintenance logs, fuel logs, or expenses reference this vehicle."
          confirmLabel={actionLoading ? 'Deleting...' : 'Delete Permanently'}
          confirmVariant="danger"
          isLoading={actionLoading}
          error={actionError}
          onConfirm={handleConfirmDelete}
          onClose={() => {
            if (!actionLoading) {
              setDeleteTarget(null);
              setActionError(null);
            }
          }}
        />
      </PermissionGuard>
    </div>
  );
};
