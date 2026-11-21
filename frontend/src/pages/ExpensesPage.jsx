import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Receipt,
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
  Eye,
  CheckCircle2
} from 'lucide-react';
import { getExpenses, deleteExpense } from '../services/expenseService.js';
import { getVehicles } from '../services/vehicleService.js';
import { getTrips } from '../services/tripService.js';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { PermissionGuard } from '../components/PermissionGuard.jsx';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';
import { ExpenseForm } from '../components/expenses/ExpenseForm.jsx';
import { ExpenseDetailsModal } from '../components/expenses/ExpenseDetailsModal.jsx';
import { useAuth } from '../hooks/useAuth.js';

const ALL_CATEGORIES = [
  'Toll',
  'Fuel',
  'Maintenance',
  'Insurance',
  'Permit',
  'Parking',
  'Fine',
  'Other'
];

const SOURCE_TYPES = ['Manual', 'Maintenance'];

const SORT_FIELDS = [
  { value: 'date', label: 'Expense Date' },
  { value: 'amount', label: 'Amount' },
  { value: 'category', label: 'Category' },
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

const renderSourceBadge = (sourceType) => {
  if (sourceType === 'Maintenance') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-medium bg-amber-500/10 text-amber-300 border-amber-500/30">
        Maintenance (System)
      </span>
    );
  }
  if (sourceType === 'Manual') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-medium bg-sky-500/10 text-sky-300 border-sky-500/30">
        Manual
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-medium bg-slate-800 text-slate-300 border-slate-700">
      Legacy
    </span>
  );
};

const isExpenseEditableOrDeletable = (expense) => {
  if (!expense) {
    return false;
  }
  if (expense.sourceType === 'Maintenance' || expense.sourceId) {
    return false;
  }
  if (
    !expense.sourceType &&
    (expense.category === 'Fuel' || expense.category === 'Maintenance')
  ) {
    return false;
  }
  return true;
};

export const ExpensesPage = () => {
  const { hasPermission, hasAnyPermission } = useAuth();
  const canManageExpenses = hasPermission('expenses:manage');
  const canReadVehicles = hasAnyPermission(['vehicles:read', 'vehicles:manage']);
  const canReadTrips = hasAnyPermission(['trips:read', 'trips:manage']);

  const [expenses, setExpenses] = useState([]);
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
  const [categoryFilter, setCategoryFilter] = useState('');
  const [sourceTypeFilter, setSourceTypeFilter] = useState('');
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
  const [selectedExpense, setSelectedExpense] = useState(null);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);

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

  const fetchExpenses = useCallback(async () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    const requestId = ++requestSequenceRef.current;

    setLoading(true);
    setError(null);

    try {
      const result = await getExpenses(
        {
          search: debouncedSearch,
          category: categoryFilter,
          sourceType: sourceTypeFilter,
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

      setExpenses(result.expenses);
      setPagination(result.pagination);
    } catch (err) {
      if (err?.code === 'ERR_CANCELED' || controller.signal.aborted) {
        return;
      }
      if (requestId !== requestSequenceRef.current) {
        return;
      }
      setError(err);
      setExpenses([]);
    } finally {
      if (requestId === requestSequenceRef.current && !controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [
    debouncedSearch,
    categoryFilter,
    sourceTypeFilter,
    vehicleFilter,
    tripFilter,
    startDateFilter,
    endDateFilter,
    sortBy,
    sortOrder,
    page
  ]);

  useEffect(() => {
    fetchExpenses();
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [fetchExpenses]);

  const currentPageTotals = useMemo(() => {
    let totalPaise = 0;
    let manualPaise = 0;
    let maintenancePaise = 0;

    for (const item of expenses) {
      if (typeof item.amount !== 'number' || !Number.isFinite(item.amount)) {
        continue;
      }
      const paise = Math.round(item.amount * 100);
      totalPaise += paise;
      if (item.sourceType === 'Manual') {
        manualPaise += paise;
      } else if (item.sourceType === 'Maintenance') {
        maintenancePaise += paise;
      }
    }

    return {
      totalAmount: totalPaise / 100,
      manualAmount: manualPaise / 100,
      maintenanceAmount: maintenancePaise / 100
    };
  }, [expenses]);

  const hasSearchOrFilterCriteria = Boolean(
    debouncedSearch ||
      categoryFilter ||
      sourceTypeFilter ||
      vehicleFilter ||
      tripFilter ||
      startDateFilter ||
      endDateFilter
  );
  const hasActiveFilters = Boolean(
    searchInput ||
      categoryFilter ||
      sourceTypeFilter ||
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
    setCategoryFilter('');
    setSourceTypeFilter('');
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
    if (!canManageExpenses) {
      return;
    }
    setEditingExpense(null);
    setIsFormOpen(true);
  };

  const handleOpenEditForm = (expense) => {
    if (!canManageExpenses || !isExpenseEditableOrDeletable(expense)) {
      return;
    }
    setEditingExpense(expense);
    setIsFormOpen(true);
  };

  const handleFormSuccess = (result) => {
    const isCreating = !editingExpense;
    setIsFormOpen(false);
    setEditingExpense(null);
    setSuccessMessage(
      result?.message ||
        (isCreating
          ? 'Operational expense recorded successfully.'
          : 'Operational expense updated successfully.')
    );
    if (isCreating && page !== 1) {
      setPage(1);
    } else {
      fetchExpenses();
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleteLoading) {
      return;
    }
    setDeleteLoading(true);
    setDeleteError(null);
    try {
      const result = await deleteExpense(deleteTarget._id);
      setDeleteTarget(null);
      setSuccessMessage(result?.message || 'Operational expense deleted successfully.');
      fetchExpenses();
    } catch (err) {
      setDeleteError(err?.message || 'Unable to delete operational expense.');
      if (err?.status === 409 || err?.status === 404) {
        fetchExpenses();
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
              <Receipt className="w-5 h-5" />
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
              Operational Expenses
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Track manual operational charges (tolls, insurance, permits, parking, fines) and read-only maintenance expenses in INR. Fuel purchases remain in Fuel Tracking.
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <button
            type="button"
            onClick={fetchExpenses}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-800 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-sky-400' : ''}`} />
            <span>Refresh</span>
          </button>

          <PermissionGuard permission="expenses:manage">
            <button
              type="button"
              onClick={handleOpenCreateForm}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white shadow-md shadow-sky-600/20 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Add Expense</span>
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

      {/* Current Page Summary Strip (explicitly scoped; FuelLog tracked separately) */}
      {!loading && !error && expenses.length > 0 && (
        <section
          aria-label="Current page expense summary"
          className="grid grid-cols-2 lg:grid-cols-4 gap-3"
        >
          <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3.5">
            <p className="text-[11px] text-slate-400">Matching Expense Records</p>
            <p className="text-base font-bold font-mono text-white mt-1">
              {pagination.totalRecords.toLocaleString()}
            </p>
          </div>
          <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3.5">
            <p className="text-[11px] text-slate-400">Current Page Total (Excl. FuelLogs)</p>
            <p className="text-base font-bold font-mono text-white mt-1">
              {formatInr(currentPageTotals.totalAmount)}
            </p>
          </div>
          <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3.5">
            <p className="text-[11px] text-slate-400">Page Manual Expenses</p>
            <p className="text-base font-bold font-mono text-sky-300 mt-1">
              {formatInr(currentPageTotals.manualAmount)}
            </p>
          </div>
          <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3.5">
            <p className="text-[11px] text-slate-400">Page Maintenance-Derived</p>
            <p className="text-base font-bold font-mono text-amber-300 mt-1">
              {formatInr(currentPageTotals.maintenanceAmount)}
            </p>
          </div>
        </section>
      )}

      {/* Search, Filters & Sorting */}
      <section
        aria-label="Expense filters"
        className="rounded-2xl bg-slate-900/70 border border-slate-800 p-4 space-y-3"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search description or vehicle..."
              aria-label="Search operational expenses"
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
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by category"
            className="px-3 py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
          >
            <option value="">All Categories</option>
            {ALL_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            value={sourceTypeFilter}
            onChange={(e) => {
              setSourceTypeFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by source"
            className="px-3 py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
          >
            <option value="">All Sources</option>
            {SOURCE_TYPES.map((src) => (
              <option key={src} value={src}>
                {src}
              </option>
            ))}
          </select>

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
            <label htmlFor="exp-start-date" className="text-slate-400 text-[11px]">
              From
            </label>
            <input
              id="exp-start-date"
              type="date"
              value={startDateFilter}
              onChange={(e) => {
                setStartDateFilter(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-slate-950/80 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-sky-500"
            />
            <label htmlFor="exp-end-date" className="text-slate-400 text-[11px]">
              To
            </label>
            <input
              id="exp-end-date"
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
              aria-label="Sort expenses by"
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
          <div className="p-6 space-y-3" aria-busy="true" aria-label="Loading expenses">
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
                {isUnauthorized ? 'Access Restricted' : 'Unable to Load Operational Expenses'}
              </h2>
              <p className="text-xs text-slate-400 max-w-md">
                {isUnauthorized
                  ? 'Your role does not permit viewing operational expense records.'
                  : error.message || 'An unexpected error occurred while fetching expenses.'}
              </p>
            </div>
            {!isUnauthorized && (
              <button
                type="button"
                onClick={fetchExpenses}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}

        {!loading && !error && expenses.length === 0 && (
          <div className="p-10 flex flex-col items-center justify-center text-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-slate-800/80 border border-slate-700 flex items-center justify-center text-slate-400">
              <Receipt className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-slate-200">
                {hasSearchOrFilterCriteria ? 'No Matching Expenses' : 'No Operational Expenses Recorded'}
              </h2>
              <p className="text-xs text-slate-400 max-w-md">
                {hasSearchOrFilterCriteria
                  ? 'No expense records matched your current filters.'
                  : 'Manual operational charges and synchronized maintenance expenses will appear here.'}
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
              <PermissionGuard permission="expenses:manage">
                <button
                  type="button"
                  onClick={handleOpenCreateForm}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Record First Expense</span>
                </button>
              </PermissionGuard>
            )}
          </div>
        )}

        {!loading && !error && expenses.length > 0 && (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <th scope="col" className="px-5 py-3.5">Date</th>
                    <th scope="col" className="px-5 py-3.5">Vehicle</th>
                    <th scope="col" className="px-5 py-3.5">Associated Trip</th>
                    <th scope="col" className="px-5 py-3.5">Category &amp; Description</th>
                    <th scope="col" className="px-5 py-3.5">Source</th>
                    <th scope="col" className="px-5 py-3.5 text-right">Amount</th>
                    <th scope="col" className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-xs">
                  {expenses.map((expense) => {
                    const canModify =
                      canManageExpenses && isExpenseEditableOrDeletable(expense);
                    return (
                      <tr key={expense._id} className="hover:bg-slate-800/40 transition-colors">
                        <td className="px-5 py-3.5 text-slate-300 whitespace-nowrap">
                          {formatDate(expense.date)}
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          {expense.vehicle ? (
                            <div>
                              <div className="font-mono font-semibold text-white">
                                {expense.vehicle.registrationNumber}
                              </div>
                              <div className="text-[11px] text-slate-400">
                                {expense.vehicle.model}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-500">Unavailable</span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 max-w-xs">
                          {expense.trip ? (
                            <div className="space-y-1">
                              <div className="text-slate-200 truncate">
                                {expense.trip.source} → {expense.trip.destination}
                              </div>
                              <StatusBadge
                                status={expense.trip.status}
                                text={expense.trip.status}
                                size="xs"
                              />
                            </div>
                          ) : (
                            <span className="text-slate-500">Vehicle-level</span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 max-w-xs">
                          <div className="font-medium text-slate-100">{expense.category}</div>
                          <div className="text-[11px] text-slate-400 truncate mt-0.5">
                            {expense.description}
                          </div>
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          {renderSourceBadge(expense.sourceType)}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono font-semibold text-white whitespace-nowrap">
                          {formatInr(expense.amount)}
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedExpense(expense)}
                              aria-label="View expense details"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>View</span>
                            </button>

                            {canModify && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditForm(expense)}
                                  aria-label="Edit expense"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeleteError(null);
                                    setDeleteTarget(expense);
                                  }}
                                  aria-label="Delete expense"
                                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-rose-500/20 text-slate-300 hover:text-rose-300 border border-slate-700 transition-colors"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-800/80">
              {expenses.map((expense) => {
                const canModify =
                  canManageExpenses && isExpenseEditableOrDeletable(expense);
                return (
                  <div key={expense._id} className="p-4 space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-white">{expense.category}</p>
                        <p className="text-[11px] text-slate-400">
                          {expense.vehicle?.registrationNumber || 'Vehicle Unavailable'} · {formatDate(expense.date)}
                        </p>
                      </div>
                      {renderSourceBadge(expense.sourceType)}
                    </div>

                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      {expense.description}
                    </p>

                    <div className="flex items-center justify-between pt-1">
                      <span className="font-mono font-semibold text-white">
                        {formatInr(expense.amount)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedExpense(expense)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View</span>
                        </button>
                        {canModify && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleOpenEditForm(expense)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteError(null);
                                setDeleteTarget(expense);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-rose-500/20 text-slate-300 hover:text-rose-300 border border-slate-700"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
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

      <ExpenseDetailsModal
        isOpen={Boolean(selectedExpense)}
        initialExpense={selectedExpense}
        onClose={() => setSelectedExpense(null)}
      />

      <ExpenseForm
        isOpen={isFormOpen}
        initialExpense={editingExpense}
        onClose={() => {
          setIsFormOpen(false);
          setEditingExpense(null);
        }}
        onSuccess={handleFormSuccess}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete Operational Expense"
        description={
          deleteTarget
            ? `Permanently delete the ${deleteTarget.category} expense (${formatInr(
                deleteTarget.amount
              )}) for ${deleteTarget.vehicle?.registrationNumber || 'this vehicle'}?`
            : ''
        }
        warningNote="Deleting this expense will not delete or alter any associated vehicle, trip, maintenance, or fuel records."
        confirmLabel="Delete Expense"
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
