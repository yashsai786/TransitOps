import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Users,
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
  UserMinus,
  UserCheck,
  Ban,
  Trash2,
  Loader2,
  ShieldX
} from 'lucide-react';
import {
  getDrivers,
  updateDriverStatus,
  deleteDriver
} from '../services/driverService.js';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { PermissionGuard } from '../components/PermissionGuard.jsx';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';
import { DriverForm } from '../components/drivers/DriverForm.jsx';
import { LicenseComplianceBadge } from '../components/drivers/LicenseComplianceBadge.jsx';
import { SafetyScoreBar } from '../components/drivers/SafetyScoreBar.jsx';
import { useAuth } from '../hooks/useAuth.js';

const LICENSE_CATEGORIES = [
  'Commercial Heavy',
  'Commercial Medium',
  'Light Vehicle',
  'Hazmat',
  'Articulated'
];

const DRIVER_STATUSES = [
  'Available',
  'On Trip',
  'Off Duty',
  'Suspended'
];

const COMPLIANCE_STATUSES = [
  'Valid',
  'Expiring Soon',
  'Expired'
];

const REINSTATEMENT_OPTIONS = [
  {
    value: 'Available',
    label: 'Available',
    hint: 'Active roster (requires valid non-expired licence and no active trips)'
  },
  {
    value: 'Off Duty',
    label: 'Off Duty',
    hint: 'Reinstated out of suspension while off duty'
  }
];

const BASE_SORT_FIELDS = [
  { value: 'createdAt', label: 'Recently Added' },
  { value: 'updatedAt', label: 'Last Updated' },
  { value: 'name', label: 'Driver Name' },
  { value: 'licenseNumber', label: 'Licence Number' },
  { value: 'licenseExpiryDate', label: 'Licence Expiry Date' }
];

const DEFAULT_PAGE_SIZE = 10;

const formatExpiryDate = (value) => {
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
    year: 'numeric',
    timeZone: 'UTC'
  });
};

export const DriversPage = () => {
  const { hasPermission, hasAnyPermission } = useAuth();
  const canManageDrivers = hasPermission('drivers:manage');
  const canViewContact = canManageDrivers;
  const canViewSafetyScore = hasAnyPermission(['drivers:manage', 'drivers:safety:read']);

  const sortFields = useMemo(() => {
    if (!canViewSafetyScore) {
      return BASE_SORT_FIELDS;
    }
    return [
      ...BASE_SORT_FIELDS,
      { value: 'safetyScore', label: 'Safety Score' }
    ];
  }, [canViewSafetyScore]);

  const [drivers, setDrivers] = useState([]);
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
  const [categoryFilter, setCategoryFilter] = useState('');
  const [complianceFilter, setComplianceFilter] = useState('');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState('desc');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);
  const [actionErrorBanner, setActionErrorBanner] = useState(null);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingDriver, setEditingDriver] = useState(null);

  const [updatingDriverId, setUpdatingDriverId] = useState(null);
  const [suspendTarget, setSuspendTarget] = useState(null);
  const [reinstateTarget, setReinstateTarget] = useState(null);
  const [reinstateStatus, setReinstateStatus] = useState('Available');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState(null);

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

  const fetchDrivers = useCallback(async () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    const requestId = ++requestSequenceRef.current;

    setLoading(true);
    setError(null);

    try {
      const effectiveSortBy =
        sortBy === 'safetyScore' && !canViewSafetyScore ? 'createdAt' : sortBy;

      const result = await getDrivers(
        {
          search: debouncedSearch,
          status: statusFilter,
          licenseCategory: categoryFilter,
          compliance: complianceFilter,
          sortBy: effectiveSortBy,
          sortOrder,
          page,
          limit: DEFAULT_PAGE_SIZE
        },
        { signal: controller.signal }
      );

      if (requestId !== requestSequenceRef.current) {
        return;
      }

      setDrivers(result.drivers);
      setPagination(result.pagination);
    } catch (err) {
      if (err?.code === 'ERR_CANCELED' || controller.signal.aborted) {
        return;
      }
      if (requestId !== requestSequenceRef.current) {
        return;
      }
      setError(err);
      setDrivers([]);
    } finally {
      if (requestId === requestSequenceRef.current && !controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [
    debouncedSearch,
    statusFilter,
    categoryFilter,
    complianceFilter,
    sortBy,
    sortOrder,
    page,
    canViewSafetyScore
  ]);

  useEffect(() => {
    fetchDrivers();

    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [fetchDrivers]);

  const handleOpenCreateForm = () => {
    if (!canManageDrivers) {
      return;
    }
    setActionErrorBanner(null);
    setEditingDriver(null);
    setIsFormOpen(true);
  };

  const handleOpenEditForm = (driver) => {
    if (!canManageDrivers || driver?.status === 'On Trip') {
      return;
    }
    setActionErrorBanner(null);
    setEditingDriver(driver);
    setIsFormOpen(true);
  };

  const handleCloseForm = () => {
    setIsFormOpen(false);
    setEditingDriver(null);
  };

  const handleFormSuccess = (result) => {
    const isCreating = !editingDriver;
    setIsFormOpen(false);
    setEditingDriver(null);
    setActionErrorBanner(null);
    setSuccessMessage(
      result?.message ||
        (isCreating ? 'Driver registered successfully.' : 'Driver updated successfully.')
    );

    if (isCreating && page !== 1) {
      setPage(1);
    } else {
      fetchDrivers();
    }
  };

  const handleQuickStatusChange = async (driver, targetStatus) => {
    if (!canManageDrivers || !driver || updatingDriverId || actionLoading) {
      return;
    }

    setUpdatingDriverId(driver._id);
    setActionErrorBanner(null);
    setSuccessMessage(null);

    try {
      const result = await updateDriverStatus(driver._id, targetStatus);
      setSuccessMessage(
        result?.message || `${driver.name} is now ${targetStatus}.`
      );
      fetchDrivers();
    } catch (err) {
      setActionErrorBanner(
        err?.message || `Unable to update ${driver.name} to ${targetStatus}.`
      );
    } finally {
      setUpdatingDriverId(null);
    }
  };

  const handleOpenSuspendDialog = (driver) => {
    if (!canManageDrivers || (driver?.status !== 'Available' && driver?.status !== 'Off Duty')) {
      return;
    }
    setActionError(null);
    setActionErrorBanner(null);
    setSuspendTarget(driver);
  };

  const handleConfirmSuspend = async () => {
    if (!suspendTarget || actionLoading) {
      return;
    }

    setActionLoading(true);
    setActionError(null);
    setSuccessMessage(null);

    try {
      const result = await updateDriverStatus(suspendTarget._id, 'Suspended');
      setSuspendTarget(null);
      setSuccessMessage(
        result?.message || `${suspendTarget.name} has been suspended.`
      );
      fetchDrivers();
    } catch (err) {
      setActionError(
        err?.message || 'Unable to suspend driver. Please verify current operational status.'
      );
    } finally {
      setActionLoading(false);
    }
  };

  const handleOpenReinstateDialog = (driver) => {
    if (!canManageDrivers || driver?.status !== 'Suspended') {
      return;
    }
    setActionError(null);
    setActionErrorBanner(null);
    setReinstateStatus(driver.isLicenseExpired ? 'Off Duty' : 'Available');
    setReinstateTarget(driver);
  };

  const handleConfirmReinstate = async () => {
    if (!reinstateTarget || actionLoading) {
      return;
    }

    setActionLoading(true);
    setActionError(null);
    setSuccessMessage(null);

    try {
      const result = await updateDriverStatus(reinstateTarget._id, reinstateStatus);
      setReinstateTarget(null);
      setSuccessMessage(
        result?.message || `${reinstateTarget.name} reinstated as ${reinstateStatus}.`
      );
      fetchDrivers();
    } catch (err) {
      setActionError(
        err?.message || 'Unable to reinstate driver. Verify licence validity and active trip assignments.'
      );
    } finally {
      setActionLoading(false);
    }
  };

  const handleOpenDeleteDialog = (driver) => {
    if (!canManageDrivers || driver?.status === 'On Trip') {
      return;
    }
    setActionError(null);
    setActionErrorBanner(null);
    setDeleteTarget(driver);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || actionLoading) {
      return;
    }

    setActionLoading(true);
    setActionError(null);
    setSuccessMessage(null);

    try {
      const result = await deleteDriver(deleteTarget._id);
      setDeleteTarget(null);
      setSuccessMessage(result?.message || 'Driver deleted successfully.');
      if (drivers.length === 1 && page > 1) {
        setPage((p) => Math.max(1, p - 1));
      } else {
        fetchDrivers();
      }
    } catch (err) {
      setActionError(
        err?.message || 'Unable to delete driver. Trip records may reference this driver.'
      );
    } finally {
      setActionLoading(false);
    }
  };

  const handleStatusChange = (event) => {
    setStatusFilter(event.target.value);
    setPage(1);
  };

  const handleCategoryChange = (event) => {
    setCategoryFilter(event.target.value);
    setPage(1);
  };

  const handleComplianceChange = (event) => {
    setComplianceFilter(event.target.value);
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
    setCategoryFilter('');
    setComplianceFilter('');
    setSortBy('createdAt');
    setSortOrder('desc');
    setPage(1);
  };

  const hasActiveFilters = Boolean(
    debouncedSearch ||
    searchInput.trim() ||
    statusFilter ||
    categoryFilter ||
    complianceFilter ||
    sortBy !== 'createdAt' ||
    sortOrder !== 'desc'
  );

  const hasSearchOrFilterCriteria = Boolean(
    debouncedSearch || statusFilter || categoryFilter || complianceFilter
  );

  const startRecord =
    pagination.totalRecords === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const endRecord = Math.min(
    pagination.page * pagination.limit,
    pagination.totalRecords
  );

  const isUnauthorizedError = error?.status === 403;

  const renderDriverActions = (driver, isMobile = false) => {
    const isOnTrip = driver.status === 'On Trip';
    const isUpdatingRow = updatingDriverId === driver._id;
    const isBusy = isUpdatingRow || actionLoading;
    const buttonSize = isMobile ? 'px-3 py-1.5' : 'px-2.5 py-1.5';

    return (
      <div className={`flex flex-wrap items-center ${isMobile ? 'justify-end' : 'justify-end'} gap-1.5`}>
        <button
          type="button"
          onClick={() => handleOpenEditForm(driver)}
          disabled={isOnTrip || isBusy}
          title={isOnTrip ? 'Cannot edit driver while On Trip' : `Edit ${driver.name}`}
          aria-label={`Edit ${driver.name}`}
          className={`inline-flex items-center gap-1 ${buttonSize} rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors disabled:opacity-40 disabled:cursor-not-allowed`}
        >
          <Pencil className="w-3 h-3" />
          <span>{isOnTrip ? 'Locked (On Trip)' : 'Edit'}</span>
        </button>

        {driver.status === 'Available' && (
          <button
            type="button"
            onClick={() => handleQuickStatusChange(driver, 'Off Duty')}
            disabled={isBusy}
            title={`Set ${driver.name} Off Duty`}
            aria-label={`Set ${driver.name} Off Duty`}
            className={`inline-flex items-center gap-1 ${buttonSize} rounded-lg text-xs font-medium bg-slate-800/80 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors disabled:opacity-40 disabled:cursor-not-allowed`}
          >
            {isUpdatingRow ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <UserMinus className="w-3 h-3" />
            )}
            <span>Set Off Duty</span>
          </button>
        )}

        {driver.status === 'Off Duty' && (
          <button
            type="button"
            onClick={() => handleQuickStatusChange(driver, 'Available')}
            disabled={isBusy}
            title={
              driver.isLicenseExpired
                ? `Cannot set ${driver.name} Available while licence is expired`
                : `Set ${driver.name} Available`
            }
            aria-label={`Set ${driver.name} Available`}
            className={`inline-flex items-center gap-1 ${buttonSize} rounded-lg text-xs font-medium bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/25 transition-colors disabled:opacity-40 disabled:cursor-not-allowed`}
          >
            {isUpdatingRow ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <UserCheck className="w-3 h-3" />
            )}
            <span>Set Available</span>
          </button>
        )}

        {(driver.status === 'Available' || driver.status === 'Off Duty') && (
          <button
            type="button"
            onClick={() => handleOpenSuspendDialog(driver)}
            disabled={isBusy}
            title={`Suspend ${driver.name}`}
            aria-label={`Suspend ${driver.name}`}
            className={`inline-flex items-center gap-1 ${buttonSize} rounded-lg text-xs font-medium bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/25 transition-colors disabled:opacity-40 disabled:cursor-not-allowed`}
          >
            <Ban className="w-3 h-3" />
            <span>Suspend</span>
          </button>
        )}

        {driver.status === 'Suspended' && (
          <button
            type="button"
            onClick={() => handleOpenReinstateDialog(driver)}
            disabled={isBusy}
            title={`Reinstate ${driver.name}`}
            aria-label={`Reinstate ${driver.name}`}
            className={`inline-flex items-center gap-1 ${buttonSize} rounded-lg text-xs font-medium bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 border border-sky-500/25 transition-colors disabled:opacity-40 disabled:cursor-not-allowed`}
          >
            <UserCheck className="w-3 h-3" />
            <span>Reinstate</span>
          </button>
        )}

        {!isOnTrip && (
          <button
            type="button"
            onClick={() => handleOpenDeleteDialog(driver)}
            disabled={isBusy}
            title={`Delete ${driver.name}`}
            aria-label={`Delete ${driver.name}`}
            className={`inline-flex items-center gap-1 ${buttonSize} rounded-lg text-xs font-medium bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/25 transition-colors disabled:opacity-40 disabled:cursor-not-allowed`}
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
          <h1 className="text-2xl font-bold text-white tracking-tight">Driver Management</h1>
          <p className="text-xs text-slate-400 mt-1">
            Monitor fleet drivers, licence compliance schedules, safety scores, and controlled availability transitions.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={fetchDrivers}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-800 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-slate-400 ${loading ? 'animate-spin text-sky-400' : ''}`} />
            <span>{loading ? 'Refreshing...' : 'Refresh'}</span>
          </button>

          <PermissionGuard permission="drivers:manage">
            <button
              type="button"
              onClick={handleOpenCreateForm}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-500 text-white shadow-sm shadow-sky-600/25 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Driver</span>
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

      {/* Action Error Feedback Banner */}
      {actionErrorBanner && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{actionErrorBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionErrorBanner(null)}
            aria-label="Dismiss error"
            className="p-1 rounded hover:bg-rose-500/20 text-rose-300 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Search, Filter & Sort Controls */}
      <section
        aria-label="Driver search and filters"
        className="rounded-xl bg-slate-900/80 border border-slate-800 p-4 space-y-3"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          {/* Search Input */}
          <div className="lg:col-span-3 relative">
            <label htmlFor="driver-search" className="sr-only">
              Search by driver name or licence number
            </label>
            <div className="pointer-events-none absolute inset-y-0 left-0 pl-3 flex items-center text-slate-500">
              <Search className="w-4 h-4" />
            </div>
            <input
              id="driver-search"
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search name or licence..."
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
          <div className="lg:col-span-2">
            <label htmlFor="driver-status-filter" className="sr-only">
              Filter by driver status
            </label>
            <select
              id="driver-status-filter"
              value={statusFilter}
              onChange={handleStatusChange}
              className="w-full px-3 py-2 rounded-lg bg-slate-950/80 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
            >
              <option value="">All Statuses</option>
              {DRIVER_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </div>

          {/* Licence Category Filter */}
          <div className="lg:col-span-2">
            <label htmlFor="driver-category-filter" className="sr-only">
              Filter by licence category
            </label>
            <select
              id="driver-category-filter"
              value={categoryFilter}
              onChange={handleCategoryChange}
              className="w-full px-3 py-2 rounded-lg bg-slate-950/80 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
            >
              <option value="">All Categories</option>
              {LICENSE_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </div>

          {/* Compliance Filter */}
          <div className="lg:col-span-2">
            <label htmlFor="driver-compliance-filter" className="sr-only">
              Filter by licence compliance
            </label>
            <select
              id="driver-compliance-filter"
              value={complianceFilter}
              onChange={handleComplianceChange}
              className="w-full px-3 py-2 rounded-lg bg-slate-950/80 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
            >
              <option value="">All Compliance</option>
              {COMPLIANCE_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </div>

          {/* Sort By & Direction */}
          <div className="lg:col-span-2 flex items-center gap-2">
            <label htmlFor="driver-sort-by" className="sr-only">
              Sort drivers by
            </label>
            <select
              id="driver-sort-by"
              value={sortBy}
              onChange={handleSortByChange}
              className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-slate-950/80 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
            >
              {sortFields.map((field) => (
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
                  : 'Unable to Load Driver Directory'}
              </h2>
              <p className="text-xs text-slate-400 max-w-md leading-relaxed">
                {isUnauthorizedError
                  ? 'Your current role does not have permission to view driver records.'
                  : 'We could not retrieve driver records from the server. Please check your connection and try again.'}
              </p>
            </div>
            {!isUnauthorizedError && (
              <button
                type="button"
                onClick={fetchDrivers}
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
          <div className="p-5 space-y-3" role="status" aria-label="Loading drivers">
            <div className="h-9 rounded-lg bg-slate-800/70 animate-pulse" />
            {Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="h-12 rounded-lg bg-slate-800/40 animate-pulse" />
            ))}
          </div>
        )}

        {/* Empty or No Matching Results State */}
        {!loading && !error && drivers.length === 0 && (
          <div className="p-12 flex flex-col items-center justify-center text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-slate-800/80 border border-slate-700/60 text-slate-400 flex items-center justify-center">
              <Users className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-sm font-semibold text-slate-200">
                {hasSearchOrFilterCriteria
                  ? 'No Matching Drivers Found'
                  : 'No Drivers Registered'}
              </h2>
              <p className="text-xs text-slate-400 max-w-md leading-relaxed">
                {hasSearchOrFilterCriteria
                  ? 'No registered drivers matched your active search or filter criteria. Adjust or reset filters to view all drivers.'
                  : 'Registered fleet drivers will appear here once added to the system.'}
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
              <PermissionGuard permission="drivers:manage">
                <button
                  type="button"
                  onClick={handleOpenCreateForm}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Register First Driver</span>
                </button>
              </PermissionGuard>
            )}
          </div>
        )}

        {/* Driver Records Table & Mobile Cards */}
        {!loading && !error && drivers.length > 0 && (
          <>
            {/* Desktop / Tablet Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <th scope="col" className="px-5 py-3.5">Driver Name</th>
                    <th scope="col" className="px-5 py-3.5">Licence</th>
                    <th scope="col" className="px-5 py-3.5">Expiry &amp; Compliance</th>
                    {canViewContact && (
                      <th scope="col" className="px-5 py-3.5">Contact</th>
                    )}
                    {canViewSafetyScore && (
                      <th scope="col" className="px-5 py-3.5">Safety Score</th>
                    )}
                    <th scope="col" className="px-5 py-3.5">Status &amp; Dispatch</th>
                    {canManageDrivers && (
                      <th scope="col" className="px-5 py-3.5 text-right">Actions</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-xs">
                  {drivers.map((driver) => {
                    const isIneligible = driver.isDispatchEligible === false;
                    const ineligibilityTitle =
                      driver.dispatchIneligibilityReasons?.join(' ') ||
                      'Ineligible for dispatch';

                    return (
                      <tr
                        key={driver._id}
                        className="hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="px-5 py-3.5 font-semibold text-white whitespace-nowrap">
                          {driver.name}
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <div className="font-mono text-slate-200">{driver.licenseNumber}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {driver.licenseCategory}
                          </div>
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="text-slate-200 font-medium mb-1 whitespace-nowrap">
                            {formatExpiryDate(driver.licenseExpiryDate)}
                          </div>
                          <LicenseComplianceBadge
                            licenseCompliance={driver.licenseCompliance}
                            daysUntilExpiry={driver.daysUntilExpiry}
                            isLicenseExpired={driver.isLicenseExpired}
                            licenseWarningDays={driver.licenseWarningDays}
                          />
                        </td>
                        {canViewContact && (
                          <td className="px-5 py-3.5 text-slate-300 font-mono whitespace-nowrap">
                            {driver.contactNumber || '—'}
                          </td>
                        )}
                        {canViewSafetyScore && (
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            <SafetyScoreBar score={driver.safetyScore} />
                          </td>
                        )}
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <div className="space-y-1.5">
                            <StatusBadge status={driver.status} text={driver.status} />
                            {isIneligible && (
                              <div
                                title={ineligibilityTitle}
                                className="inline-flex items-center gap-1 text-[11px] text-rose-300/90"
                              >
                                <ShieldX className="w-3 h-3 text-rose-400 shrink-0" />
                                <span>Dispatch ineligible</span>
                              </div>
                            )}
                          </div>
                        </td>
                        {canManageDrivers && (
                          <td className="px-5 py-3.5 text-right whitespace-nowrap">
                            {renderDriverActions(driver, false)}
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
              {drivers.map((driver) => {
                const isIneligible = driver.isDispatchEligible === false;
                const ineligibilityTitle =
                  driver.dispatchIneligibilityReasons?.join(' ') ||
                  'Ineligible for dispatch';

                return (
                  <article key={driver._id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-white">{driver.name}</p>
                        <p className="font-mono text-xs text-slate-300 mt-0.5">
                          {driver.licenseNumber} &middot; {driver.licenseCategory}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <StatusBadge status={driver.status} text={driver.status} size="xs" />
                        {isIneligible && (
                          <span
                            title={ineligibilityTitle}
                            className="inline-flex items-center gap-1 text-[10px] text-rose-300/90"
                          >
                            <ShieldX className="w-3 h-3 text-rose-400" />
                            <span>Dispatch ineligible</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <dl className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                      <div className="col-span-2 rounded-lg bg-slate-950/60 border border-slate-800/80 p-2.5 space-y-1.5">
                        <dt className="text-slate-500">Licence Expiry &amp; Compliance</dt>
                        <dd className="text-slate-200 font-medium">
                          {formatExpiryDate(driver.licenseExpiryDate)}
                        </dd>
                        <LicenseComplianceBadge
                          licenseCompliance={driver.licenseCompliance}
                          daysUntilExpiry={driver.daysUntilExpiry}
                          isLicenseExpired={driver.isLicenseExpired}
                          licenseWarningDays={driver.licenseWarningDays}
                        />
                      </div>
                      {canViewSafetyScore && (
                        <div className="rounded-lg bg-slate-950/60 border border-slate-800/80 p-2.5">
                          <dt className="text-slate-500 mb-1">Safety Score</dt>
                          <dd>
                            <SafetyScoreBar score={driver.safetyScore} />
                          </dd>
                        </div>
                      )}
                      {canViewContact && (
                        <div className="rounded-lg bg-slate-950/60 border border-slate-800/80 p-2.5">
                          <dt className="text-slate-500">Contact Number</dt>
                          <dd className="text-slate-200 font-mono mt-1">
                            {driver.contactNumber || '—'}
                          </dd>
                        </div>
                      )}
                    </dl>

                    <PermissionGuard permission="drivers:manage">
                      <div className="pt-1">
                        {renderDriverActions(driver, true)}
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
                <span className="font-medium text-slate-200">{pagination.totalRecords}</span> drivers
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

      {/* Reusable Driver Create / Edit Modal & Action Confirmations */}
      <PermissionGuard permission="drivers:manage">
        <DriverForm
          isOpen={isFormOpen}
          initialDriver={editingDriver}
          onClose={handleCloseForm}
          onSuccess={handleFormSuccess}
        />

        {/* Suspension Confirmation Dialog */}
        <ConfirmDialog
          isOpen={Boolean(suspendTarget)}
          title="Suspend Driver"
          description={
            suspendTarget
              ? `Are you sure you want to suspend ${suspendTarget.name} (${suspendTarget.licenseNumber})?`
              : ''
          }
          warningNote="Suspending immediately marks this driver as Suspended and blocks dispatch eligibility while preserving all historical trip records. You may reinstate them later through an authorized reinstatement action."
          confirmLabel={actionLoading ? 'Suspending...' : 'Confirm Suspension'}
          confirmVariant="amber"
          isLoading={actionLoading}
          error={actionError}
          onConfirm={handleConfirmSuspend}
          onClose={() => {
            if (!actionLoading) {
              setSuspendTarget(null);
              setActionError(null);
            }
          }}
        />

        {/* Reinstatement Confirmation Dialog */}
        <ConfirmDialog
          isOpen={Boolean(reinstateTarget)}
          title="Reinstate Driver"
          description={
            reinstateTarget
              ? `Choose the target operational status for reinstating ${reinstateTarget.name} (${reinstateTarget.licenseNumber}):`
              : ''
          }
          warningNote={
            reinstateTarget?.isLicenseExpired && reinstateStatus === 'Available'
              ? 'This driver currently has an expired licence. Restoring to Available requires renewing the licence expiry date first; choose Off Duty or renew the licence before marking Available.'
              : 'Restoring a driver to Available verifies valid licence compliance and absence of conflicting active trip assignments.'
          }
          confirmLabel={actionLoading ? 'Reinstating...' : `Reinstate as ${reinstateStatus}`}
          confirmVariant="emerald"
          isLoading={actionLoading}
          error={actionError}
          onConfirm={handleConfirmReinstate}
          onClose={() => {
            if (!actionLoading) {
              setReinstateTarget(null);
              setActionError(null);
            }
          }}
        >
          <fieldset className="space-y-2">
            <legend className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Reinstatement Status
            </legend>
            <div className="grid grid-cols-1 gap-2">
              {REINSTATEMENT_OPTIONS.map((option) => (
                <label
                  key={option.value}
                  className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                    reinstateStatus === option.value
                      ? 'bg-sky-500/10 border-sky-500/40 text-white'
                      : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <input
                    type="radio"
                    name="reinstate-status"
                    value={option.value}
                    checked={reinstateStatus === option.value}
                    onChange={() => {
                      setReinstateStatus(option.value);
                      setActionError(null);
                    }}
                    disabled={actionLoading}
                    className="mt-0.5 accent-sky-500"
                  />
                  <div>
                    <div className="text-xs font-semibold">{option.label}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{option.hint}</div>
                  </div>
                </label>
              ))}
            </div>
          </fieldset>
        </ConfirmDialog>

        {/* Permanent Deletion Confirmation Dialog */}
        <ConfirmDialog
          isOpen={Boolean(deleteTarget)}
          title="Delete Driver Permanently"
          description={
            deleteTarget
              ? `Are you sure you want to permanently delete ${deleteTarget.name} (${deleteTarget.licenseNumber}) from Driver Management?`
              : ''
          }
          warningNote="This action permanently deletes the driver record and cannot be undone. Deletion is blocked automatically if this driver is On Trip or referenced by any trip history."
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
