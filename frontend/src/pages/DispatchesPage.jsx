import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Navigation,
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
  Trash2,
  CheckCircle2,
  Send,
  CheckSquare,
  Ban
} from 'lucide-react';
import { getTrips, deleteTrip, dispatchTrip } from '../services/tripService.js';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { PermissionGuard } from '../components/PermissionGuard.jsx';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';
import { TripDetailsModal } from '../components/trips/TripDetailsModal.jsx';
import { TripForm } from '../components/trips/TripForm.jsx';
import { CompleteTripForm } from '../components/trips/CompleteTripForm.jsx';
import { CancelTripDialog } from '../components/trips/CancelTripDialog.jsx';
import { useAuth } from '../hooks/useAuth.js';

const TRIP_STATUSES = [
  'Draft',
  'Dispatched',
  'Completed',
  'Cancelled'
];

const SORT_FIELDS = [
  { value: 'createdAt', label: 'Recently Created' },
  { value: 'updatedAt', label: 'Last Updated' },
  { value: 'source', label: 'Source' },
  { value: 'destination', label: 'Destination' },
  { value: 'cargoWeight', label: 'Cargo Weight' },
  { value: 'plannedDistance', label: 'Planned Distance' },
  { value: 'status', label: 'Status' }
];

const DEFAULT_PAGE_SIZE = 10;

const formatTripReference = (id) => {
  if (typeof id !== 'string' || id.length < 8) {
    return id || '—';
  }
  return `…${id.slice(-8).toUpperCase()}`;
};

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

const formatCargoWeight = (weight) => {
  if (typeof weight !== 'number' || !Number.isFinite(weight)) {
    return '—';
  }
  return `${weight.toLocaleString()} kg`;
};

const formatPlannedDistance = (distance) => {
  if (typeof distance !== 'number' || !Number.isFinite(distance) || distance <= 0) {
    return null;
  }
  return `${distance.toLocaleString()} km`;
};

export const DispatchesPage = () => {
  const { hasPermission, hasAnyPermission } = useAuth();
  const canCreateTrip = hasAnyPermission(['trips:create', 'trips:manage']);
  const canUpdateTrip = hasAnyPermission(['trips:update', 'trips:manage']);
  const canDispatchTrip = hasAnyPermission(['trips:dispatch', 'trips:manage']);
  const canDeleteTrip = hasPermission('trips:manage');

  const [trips, setTrips] = useState([]);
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
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState('desc');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);
  const [selectedTrip, setSelectedTrip] = useState(null);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingTrip, setEditingTrip] = useState(null);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState(null);

  const [dispatchTarget, setDispatchTarget] = useState(null);
  const [dispatchLoading, setDispatchLoading] = useState(false);
  const [dispatchError, setDispatchError] = useState(null);

  const [completeTarget, setCompleteTarget] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);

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

  const fetchTrips = useCallback(async () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    const requestId = ++requestSequenceRef.current;

    setLoading(true);
    setError(null);

    try {
      const result = await getTrips(
        {
          search: debouncedSearch,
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

      setTrips(result.trips);
      setPagination(result.pagination);
    } catch (err) {
      if (err?.code === 'ERR_CANCELED' || controller.signal.aborted) {
        return;
      }
      if (requestId !== requestSequenceRef.current) {
        return;
      }
      setError(err);
      setTrips([]);
    } finally {
      if (requestId === requestSequenceRef.current && !controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [debouncedSearch, statusFilter, sortBy, sortOrder, page]);

  useEffect(() => {
    fetchTrips();

    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [fetchTrips]);

  const handleOpenCreateForm = () => {
    if (!canCreateTrip) {
      return;
    }
    setEditingTrip(null);
    setIsFormOpen(true);
  };

  const handleOpenEditForm = (trip) => {
    if (!canUpdateTrip || trip?.status !== 'Draft') {
      return;
    }
    setEditingTrip(trip);
    setIsFormOpen(true);
  };

  const handleCloseForm = () => {
    setIsFormOpen(false);
    setEditingTrip(null);
  };

  const handleFormSuccess = (result) => {
    const isCreating = !editingTrip;
    setIsFormOpen(false);
    setEditingTrip(null);
    setSuccessMessage(
      result?.message ||
        (isCreating ? 'Draft trip created successfully.' : 'Trip updated successfully.')
    );

    if (isCreating && page !== 1) {
      setPage(1);
    } else {
      fetchTrips();
    }
  };

  const handleOpenDeleteDialog = (trip) => {
    if (!canDeleteTrip || trip?.status !== 'Draft') {
      return;
    }
    setDeleteError(null);
    setDeleteTarget(trip);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleteLoading) {
      return;
    }

    setDeleteLoading(true);
    setDeleteError(null);

    try {
      const result = await deleteTrip(deleteTarget._id);
      setDeleteTarget(null);
      setSuccessMessage(result?.message || 'Draft trip deleted successfully.');
      if (trips.length === 1 && page > 1) {
        setPage((p) => Math.max(1, p - 1));
      } else {
        fetchTrips();
      }
    } catch (err) {
      setDeleteError(
        err?.message || 'Unable to delete draft trip. Dependent records may reference this trip.'
      );
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleOpenDispatchDialog = (trip) => {
    if (!canDispatchTrip || trip?.status !== 'Draft') {
      return;
    }
    setDispatchError(null);
    setDispatchTarget(trip);
  };

  const handleConfirmDispatch = async () => {
    if (!dispatchTarget || dispatchLoading) {
      return;
    }

    setDispatchLoading(true);
    setDispatchError(null);

    try {
      const result = await dispatchTrip(dispatchTarget._id);
      setDispatchTarget(null);
      setSuccessMessage(result?.message || 'Trip dispatched successfully.');
      fetchTrips();
    } catch (err) {
      setDispatchError(
        err?.message || 'Unable to dispatch trip. Assigned resources may no longer be eligible.'
      );
      if (err?.status === 409 || err?.status === 404) {
        fetchTrips();
      }
    } finally {
      setDispatchLoading(false);
    }
  };

  const handleOpenCompleteModal = (trip) => {
    if (!canUpdateTrip || trip?.status !== 'Dispatched') {
      return;
    }
    setCompleteTarget(trip);
  };

  const handleCompleteSuccess = (result) => {
    setCompleteTarget(null);
    setSuccessMessage(result?.message || 'Trip completed successfully.');
    fetchTrips();
  };

  const handleOpenCancelDialog = (trip) => {
    if (!canUpdateTrip || (trip?.status !== 'Draft' && trip?.status !== 'Dispatched')) {
      return;
    }
    setCancelTarget(trip);
  };

  const handleCancelSuccess = (result) => {
    setCancelTarget(null);
    setSuccessMessage(result?.message || 'Trip cancelled successfully.');
    fetchTrips();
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
    setStatusFilter('');
    setSortBy('createdAt');
    setSortOrder('desc');
    setPage(1);
  };

  const hasActiveFilters = Boolean(
    debouncedSearch ||
    searchInput.trim() ||
    statusFilter ||
    sortBy !== 'createdAt' ||
    sortOrder !== 'desc'
  );

  const hasSearchOrFilterCriteria = Boolean(debouncedSearch || statusFilter);

  const startRecord =
    pagination.totalRecords === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const endRecord = Math.min(
    pagination.page * pagination.limit,
    pagination.totalRecords
  );

  const isUnauthorizedError = error?.status === 403;

  const renderTripActions = (trip, isMobile = false) => {
    const isDraft = trip.status === 'Draft';
    const isDispatched = trip.status === 'Dispatched';
    const buttonPad = isMobile ? 'px-3 py-1.5' : 'px-2.5 py-1.5';

    return (
      <div className="flex flex-wrap items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={() => setSelectedTrip(trip)}
          aria-label={`View trip details from ${trip.source} to ${trip.destination}`}
          className={`inline-flex items-center gap-1 ${buttonPad} rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors`}
        >
          <Eye className="w-3 h-3" />
          <span>{isMobile ? 'View Details' : 'View'}</span>
        </button>

        {isDraft && canUpdateTrip && (
          <button
            type="button"
            onClick={() => handleOpenEditForm(trip)}
            title={`Edit draft trip (${trip.source} to ${trip.destination})`}
            aria-label={`Edit draft trip from ${trip.source} to ${trip.destination}`}
            className={`inline-flex items-center gap-1 ${buttonPad} rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors`}
          >
            <Pencil className="w-3 h-3" />
            <span>Edit</span>
          </button>
        )}

        {isDraft && canDispatchTrip && (
          <button
            type="button"
            onClick={() => handleOpenDispatchDialog(trip)}
            title={`Dispatch trip (${trip.source} to ${trip.destination})`}
            aria-label={`Dispatch trip from ${trip.source} to ${trip.destination}`}
            className={`inline-flex items-center gap-1 ${buttonPad} rounded-lg text-xs font-medium bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 border border-sky-500/30 transition-colors`}
          >
            <Send className="w-3 h-3" />
            <span>Dispatch</span>
          </button>
        )}

        {isDispatched && canUpdateTrip && (
          <button
            type="button"
            onClick={() => handleOpenCompleteModal(trip)}
            title={`Complete trip (${trip.source} to ${trip.destination})`}
            aria-label={`Complete trip from ${trip.source} to ${trip.destination}`}
            className={`inline-flex items-center gap-1 ${buttonPad} rounded-lg text-xs font-medium bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 transition-colors`}
          >
            <CheckSquare className="w-3 h-3" />
            <span>Complete</span>
          </button>
        )}

        {(isDraft || isDispatched) && canUpdateTrip && (
          <button
            type="button"
            onClick={() => handleOpenCancelDialog(trip)}
            title={`Cancel trip (${trip.source} to ${trip.destination})`}
            aria-label={`Cancel trip from ${trip.source} to ${trip.destination}`}
            className={`inline-flex items-center gap-1 ${buttonPad} rounded-lg text-xs font-medium bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/25 transition-colors`}
          >
            <Ban className="w-3 h-3" />
            <span>Cancel</span>
          </button>
        )}

        {isDraft && canDeleteTrip && (
          <button
            type="button"
            onClick={() => handleOpenDeleteDialog(trip)}
            title={`Delete draft trip (${trip.source} to ${trip.destination})`}
            aria-label={`Delete draft trip from ${trip.source} to ${trip.destination}`}
            className={`inline-flex items-center gap-1 ${buttonPad} rounded-lg text-xs font-medium bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/25 transition-colors`}
          >
            <Trash2 className="w-3 h-3" />
            <span>Delete</span>
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Dispatch Management</h1>
          <p className="text-xs text-slate-400 mt-1">
            Monitor fleet trip plans, vehicle and driver assignments, cargo loads, and dispatch statuses.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={fetchTrips}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-800 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-slate-400 ${loading ? 'animate-spin text-sky-400' : ''}`} />
            <span>{loading ? 'Refreshing...' : 'Refresh'}</span>
          </button>

          <PermissionGuard anyPermissions={['trips:create', 'trips:manage']}>
            <button
              type="button"
              onClick={handleOpenCreateForm}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-500 text-white shadow-sm shadow-sky-600/25 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Trip</span>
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
        aria-label="Trip search and filters"
        className="rounded-xl bg-slate-900/80 border border-slate-800 p-4 space-y-3"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          {/* Search Input */}
          <div className="lg:col-span-5 relative">
            <label htmlFor="trip-search" className="sr-only">
              Search by source or destination
            </label>
            <div className="pointer-events-none absolute inset-y-0 left-0 pl-3 flex items-center text-slate-500">
              <Search className="w-4 h-4" />
            </div>
            <input
              id="trip-search"
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search source or destination..."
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

          {/* Status Filter */}
          <div className="lg:col-span-3">
            <label htmlFor="trip-status-filter" className="sr-only">
              Filter by trip status
            </label>
            <select
              id="trip-status-filter"
              value={statusFilter}
              onChange={handleStatusChange}
              className="w-full px-3 py-2 rounded-lg bg-slate-950/80 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
            >
              <option value="">All Statuses</option>
              {TRIP_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </div>

          {/* Sort By & Direction */}
          <div className="lg:col-span-3 flex items-center gap-2">
            <label htmlFor="trip-sort-by" className="sr-only">
              Sort trips by
            </label>
            <select
              id="trip-sort-by"
              value={sortBy}
              onChange={handleSortByChange}
              className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-slate-950/80 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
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
                  : 'Unable to Load Dispatch Records'}
              </h2>
              <p className="text-xs text-slate-400 max-w-md leading-relaxed">
                {isUnauthorizedError
                  ? 'Your current role does not have permission to view trip dispatch records.'
                  : error?.message || 'We could not retrieve trip records from the server. Please check your connection and try again.'}
              </p>
            </div>
            {!isUnauthorizedError && (
              <button
                type="button"
                onClick={fetchTrips}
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
          <div className="p-5 space-y-3" role="status" aria-label="Loading dispatch records">
            <div className="h-9 rounded-lg bg-slate-800/70 animate-pulse" />
            {Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="h-12 rounded-lg bg-slate-800/40 animate-pulse" />
            ))}
          </div>
        )}

        {/* Empty or No Matching Results State */}
        {!loading && !error && trips.length === 0 && (
          <div className="p-12 flex flex-col items-center justify-center text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-slate-800/80 border border-slate-700/60 text-slate-400 flex items-center justify-center">
              <Navigation className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-sm font-semibold text-slate-200">
                {hasSearchOrFilterCriteria
                  ? 'No Matching Trips Found'
                  : 'No Trips Recorded'}
              </h2>
              <p className="text-xs text-slate-400 max-w-md leading-relaxed">
                {hasSearchOrFilterCriteria
                  ? 'No trip records matched your active search or status filter. Adjust or reset filters to view all trips.'
                  : 'Trip dispatch records will appear here once planned in the system.'}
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
              <PermissionGuard anyPermissions={['trips:create', 'trips:manage']}>
                <button
                  type="button"
                  onClick={handleOpenCreateForm}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create First Trip</span>
                </button>
              </PermissionGuard>
            )}
          </div>
        )}

        {/* Trip Records Table & Mobile Cards */}
        {!loading && !error && trips.length > 0 && (
          <>
            {/* Desktop / Tablet Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <th scope="col" className="px-5 py-3.5">Trip ID</th>
                    <th scope="col" className="px-5 py-3.5">Route</th>
                    <th scope="col" className="px-5 py-3.5">Vehicle</th>
                    <th scope="col" className="px-5 py-3.5">Driver</th>
                    <th scope="col" className="px-5 py-3.5 text-right">Cargo Weight</th>
                    <th scope="col" className="px-5 py-3.5 text-right">Planned Distance</th>
                    <th scope="col" className="px-5 py-3.5">Status</th>
                    <th scope="col" className="px-5 py-3.5">Created</th>
                    <th scope="col" className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-xs">
                  {trips.map((trip) => {
                    const distanceLabel = formatPlannedDistance(trip.plannedDistance);
                    return (
                      <tr
                        key={trip._id}
                        className="hover:bg-slate-800/40 transition-colors"
                      >
                        <td
                          className="px-5 py-3.5 font-mono text-slate-300 whitespace-nowrap"
                          title={trip._id}
                        >
                          {formatTripReference(trip._id)}
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="font-semibold text-white">{trip.source}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            to {trip.destination}
                          </div>
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          {trip.vehicle ? (
                            <>
                              <div className="font-mono font-medium text-slate-200">
                                {trip.vehicle.registrationNumber}
                              </div>
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                {trip.vehicle.model}
                              </div>
                            </>
                          ) : (
                            <span className="text-slate-500">—</span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          {trip.driver ? (
                            <>
                              <div className="font-medium text-slate-200">{trip.driver.name}</div>
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                {trip.driver.licenseCategory}
                              </div>
                            </>
                          ) : (
                            <span className="text-slate-500">—</span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-slate-200 text-right font-mono whitespace-nowrap">
                          {formatCargoWeight(trip.cargoWeight)}
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          {distanceLabel ? (
                            <span className="font-mono text-slate-200">{distanceLabel}</span>
                          ) : (
                            <span className="text-[11px] italic text-slate-500">
                              Not planned
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <StatusBadge status={trip.status} text={trip.status} />
                        </td>
                        <td className="px-5 py-3.5 text-slate-400 whitespace-nowrap">
                          {formatDate(trip.createdAt)}
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          {renderTripActions(trip, false)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card Presentation */}
            <div className="md:hidden divide-y divide-slate-800/80">
              {trips.map((trip) => {
                const distanceLabel = formatPlannedDistance(trip.plannedDistance);
                return (
                  <article key={trip._id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-white">
                          {trip.source} &rarr; {trip.destination}
                        </p>
                        <p className="font-mono text-[11px] text-slate-400 mt-0.5" title={trip._id}>
                          ID: {formatTripReference(trip._id)} &middot; {formatDate(trip.createdAt)}
                        </p>
                      </div>
                      <StatusBadge status={trip.status} text={trip.status} size="xs" />
                    </div>

                    <dl className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                      <div className="rounded-lg bg-slate-950/60 border border-slate-800/80 p-2">
                        <dt className="text-slate-500">Vehicle</dt>
                        <dd className="text-slate-200 font-mono mt-0.5">
                          {trip.vehicle?.registrationNumber || '—'}
                        </dd>
                      </div>
                      <div className="rounded-lg bg-slate-950/60 border border-slate-800/80 p-2">
                        <dt className="text-slate-500">Driver</dt>
                        <dd className="text-slate-200 mt-0.5">
                          {trip.driver?.name || '—'}
                        </dd>
                      </div>
                      <div className="rounded-lg bg-slate-950/60 border border-slate-800/80 p-2">
                        <dt className="text-slate-500">Cargo Weight</dt>
                        <dd className="text-slate-200 font-mono mt-0.5">
                          {formatCargoWeight(trip.cargoWeight)}
                        </dd>
                      </div>
                      <div className="rounded-lg bg-slate-950/60 border border-slate-800/80 p-2">
                        <dt className="text-slate-500">Planned Distance</dt>
                        <dd className="mt-0.5">
                          {distanceLabel ? (
                            <span className="text-slate-200 font-mono">{distanceLabel}</span>
                          ) : (
                            <span className="italic text-slate-500">Not planned</span>
                          )}
                        </dd>
                      </div>
                    </dl>

                    <div className="pt-1">
                      {renderTripActions(trip, true)}
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Pagination Footer */}
            <div className="px-5 py-3.5 border-t border-slate-800 bg-slate-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-400">
              <p>
                Showing <span className="font-medium text-slate-200">{startRecord}</span>–
                <span className="font-medium text-slate-200">{endRecord}</span> of{' '}
                <span className="font-medium text-slate-200">{pagination.totalRecords}</span> trips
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

      {/* Read-Only Trip Details Modal */}
      <TripDetailsModal
        isOpen={Boolean(selectedTrip)}
        initialTrip={selectedTrip}
        onClose={() => setSelectedTrip(null)}
      />

      {/* Reusable Trip Create / Draft Edit Modal */}
      <PermissionGuard anyPermissions={['trips:create', 'trips:update', 'trips:manage']}>
        <TripForm
          isOpen={isFormOpen}
          initialTrip={editingTrip}
          onClose={handleCloseForm}
          onSuccess={handleFormSuccess}
        />
      </PermissionGuard>

      {/* Draft Trip Permanent Deletion Confirmation */}
      <PermissionGuard permission="trips:manage">
        <ConfirmDialog
          isOpen={Boolean(deleteTarget)}
          title="Delete Draft Trip"
          description={
            deleteTarget
              ? `Are you sure you want to permanently delete the Draft trip from ${deleteTarget.source} to ${deleteTarget.destination}?`
              : ''
          }
          warningNote="This permanently removes the Draft trip record and cannot be undone. Deletion is blocked automatically if fuel logs or expenses reference this trip."
          confirmLabel={deleteLoading ? 'Deleting...' : 'Delete Draft'}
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
      </PermissionGuard>

      {/* Atomic Trip Dispatch Confirmation */}
      <PermissionGuard anyPermissions={['trips:dispatch', 'trips:manage']}>
        <ConfirmDialog
          isOpen={Boolean(dispatchTarget)}
          title="Dispatch Trip"
          description={
            dispatchTarget
              ? `Confirm dispatching the Draft trip from ${dispatchTarget.source} to ${dispatchTarget.destination}?`
              : ''
          }
          warningNote="Dispatching atomically marks the assigned vehicle and driver as On Trip and captures the vehicle's current odometer as the starting odometer."
          confirmLabel={dispatchLoading ? 'Dispatching...' : 'Confirm Dispatch'}
          confirmVariant="emerald"
          isLoading={dispatchLoading}
          error={dispatchError}
          onConfirm={handleConfirmDispatch}
          onClose={() => {
            if (!dispatchLoading) {
              setDispatchTarget(null);
              setDispatchError(null);
            }
          }}
        >
          {dispatchTarget && (
            <dl className="rounded-xl bg-slate-950/60 border border-slate-800 p-3.5 grid grid-cols-2 gap-2.5 text-[11px]">
              <div>
                <dt className="text-slate-500">Vehicle</dt>
                <dd className="text-white font-mono font-semibold mt-0.5">
                  {dispatchTarget.vehicle?.registrationNumber || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Driver</dt>
                <dd className="text-white font-semibold mt-0.5">
                  {dispatchTarget.driver?.name || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Cargo / Capacity</dt>
                <dd className="text-slate-200 font-mono mt-0.5">
                  {formatCargoWeight(dispatchTarget.cargoWeight)} /{' '}
                  {typeof dispatchTarget.vehicle?.maxLoadCapacity === 'number'
                    ? `${dispatchTarget.vehicle.maxLoadCapacity.toLocaleString()} kg`
                    : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Planned Distance</dt>
                <dd className="text-slate-200 font-mono mt-0.5">
                  {formatPlannedDistance(dispatchTarget.plannedDistance) || 'Not planned'}
                </dd>
              </div>
            </dl>
          )}
        </ConfirmDialog>
      </PermissionGuard>

      {/* Dispatched Trip Completion Modal */}
      <PermissionGuard anyPermissions={['trips:update', 'trips:manage']}>
        <CompleteTripForm
          isOpen={Boolean(completeTarget)}
          trip={completeTarget}
          onClose={() => setCompleteTarget(null)}
          onSuccess={handleCompleteSuccess}
          onConflictRefresh={fetchTrips}
        />

        {/* Draft / Dispatched Trip Cancellation Dialog */}
        <CancelTripDialog
          isOpen={Boolean(cancelTarget)}
          trip={cancelTarget}
          onClose={() => setCancelTarget(null)}
          onSuccess={handleCancelSuccess}
          onConflictRefresh={fetchTrips}
        />
      </PermissionGuard>
    </div>
  );
};
