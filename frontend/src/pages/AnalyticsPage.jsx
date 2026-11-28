import { useState, useRef } from 'react';
import { BarChart3, RefreshCw, AlertTriangle, Download, Loader2 } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.js';
import { useAnalytics } from '../hooks/useAnalytics.js';
import { exportReport } from '../services/reportService.js';
import { AnalyticsFilters } from '../components/reports/AnalyticsFilters.jsx';
import { FinancialKpiCards } from '../components/reports/FinancialKpiCards.jsx';
import { ReportDataQuality } from '../components/reports/ReportDataQuality.jsx';
import { FuelEfficiencyChart } from '../components/reports/FuelEfficiencyChart.jsx';
import { ExpenseBreakdownChart } from '../components/reports/ExpenseBreakdownChart.jsx';
import { FinancialTrendChart } from '../components/reports/FinancialTrendChart.jsx';
import { VehiclePerformanceTable } from '../components/reports/VehiclePerformanceTable.jsx';

const formatTimestamp = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
};

export const AnalyticsPage = () => {
  const { hasPermission } = useAuth();
  const canViewFinance = hasPermission('finance:read');
  const [exportType, setExportType] = useState('operating-costs');
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState(null);
  const isExportingRef = useRef(false);

  const {
    filters,
    hasActiveFilters,
    dateValidationError,
    vehicleOptions,
    setVehicleType,
    setVehicleId,
    applyPreset,
    setCustomDateRange,
    setSort,
    setPage,
    resetFilters,
    refresh,
    refreshing,
    lastUpdated,
    fuelReport,
    fuelLoading,
    fuelError,
    retryFuel,
    costReport,
    costLoading,
    costError,
    retryCosts,
    perfReport,
    perfLoading,
    perfError,
    retryPerf
  } = useAnalytics({ canViewFinance });

  const anyError = fuelError || costError || perfError;
  const periodLabel =
    perfReport?.appliedFilters?.periodLabel ||
    (filters.startDate && filters.endDate
      ? `${filters.startDate} to ${filters.endDate}`
      : 'All Recorded History');

  const handleExportCsv = async () => {
    if (isExportingRef.current || dateValidationError) {
      return;
    }
    isExportingRef.current = true;
    setIsExporting(true);
    setExportError(null);

    try {
      const sortByParam =
        exportType === 'fuel-efficiency'
          ? 'fuelEfficiency'
          : exportType === 'vehicle-performance'
            ? filters.sortBy
            : filters.sortBy === 'roi' || filters.sortBy === 'actualRevenue' || filters.sortBy === 'acquisitionCost'
              ? 'totalOperatingCost'
              : filters.sortBy;

      await exportReport(exportType, {
        vehicleType: filters.vehicleType,
        vehicleId: filters.vehicleId,
        startDate: filters.startDate,
        endDate: filters.endDate,
        sortBy: sortByParam,
        sortOrder: filters.sortOrder
      });
    } catch (err) {
      setExportError(err?.message || 'Unable to export CSV report.');
    } finally {
      isExportingRef.current = false;
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-3 border-b border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-sky-400" />
            <h1 className="text-2xl font-bold text-white tracking-tight">
              Analytics &amp; Financial Reports
            </h1>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Fleet-wide and vehicle-wise operating expenditure, fuel efficiency (km/L), cost per kilometre, and project ROI.
          </p>
          {lastUpdated && (
            <p className="text-[11px] text-slate-500 mt-1 font-mono">
              Last updated: {formatTimestamp(lastUpdated)}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
          <div className="flex items-center gap-1.5 rounded-lg bg-slate-900 border border-slate-800 p-1">
            <label htmlFor="analytics-export-type" className="sr-only">
              Select CSV report type
            </label>
            <select
              id="analytics-export-type"
              value={exportType}
              onChange={(e) => {
                setExportType(e.target.value);
                if (exportError) setExportError(null);
              }}
              disabled={isExporting}
              className="bg-transparent px-2 py-1 text-xs text-slate-200 focus:outline-none"
            >
              <option value="fuel-efficiency" className="bg-slate-900">
                Fuel Efficiency Report
              </option>
              <option value="operating-costs" className="bg-slate-900">
                Operating Cost Report
              </option>
              {canViewFinance && (
                <option value="vehicle-performance" className="bg-slate-900">
                  Vehicle Performance Report
                </option>
              )}
            </select>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={isExporting || Boolean(dateValidationError)}
              className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md bg-sky-600 hover:bg-sky-500 text-white transition-colors disabled:opacity-50"
            >
              {isExporting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>{isExporting ? 'Exporting...' : 'Export CSV'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={refresh}
            disabled={refreshing || Boolean(dateValidationError)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-800 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-sky-400' : 'text-slate-400'}`} />
            <span>{refreshing ? 'Refreshing...' : 'Refresh Reports'}</span>
          </button>
        </div>
      </div>

      {exportError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs"
        >
          <span>CSV Export Failed: {exportError}</span>
          <button
            type="button"
            onClick={() => setExportError(null)}
            className="px-2 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-100 font-medium shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Independent Partial Failure Notice */}
      {anyError && (fuelReport || costReport || perfReport) && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              One or more report requests failed. Successfully loaded sections remain visible; displayed data may be stale.
            </span>
          </div>
          <button
            type="button"
            onClick={refresh}
            className="px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 font-medium shrink-0"
          >
            Retry All
          </button>
        </div>
      )}

      {/* Reporting Filters */}
      <AnalyticsFilters
        filters={filters}
        vehicleOptions={vehicleOptions}
        hasActiveFilters={hasActiveFilters}
        dateValidationError={dateValidationError}
        isRefreshing={refreshing || fuelLoading || costLoading || perfLoading}
        onVehicleTypeChange={setVehicleType}
        onVehicleIdChange={setVehicleId}
        onPresetChange={applyPreset}
        onCustomDateRangeChange={setCustomDateRange}
        onReset={resetFilters}
        onRefresh={refresh}
      />

      {/* Financial KPI Cards */}
      <FinancialKpiCards
        costSummary={costReport?.summary}
        fuelSummary={fuelReport?.summary}
        fleetRoi={perfReport?.fleetRoi}
        canViewFinance={canViewFinance}
        loading={costLoading || fuelLoading}
      />

      {/* Data Quality & Reconciliation Indicators */}
      <ReportDataQuality
        reconciliation={costReport?.reconciliation || perfReport?.reconciliation}
        fuelSummary={fuelReport?.summary}
        costSummary={costReport?.summary}
        fleetRoi={perfReport?.fleetRoi}
      />

      {/* Charts Row: Fuel Efficiency & Expenditure Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <FuelEfficiencyChart
          data={fuelReport}
          loading={fuelLoading}
          error={fuelError}
          onRetry={retryFuel}
        />

        <ExpenseBreakdownChart
          categories={costReport?.categoryBreakdown}
          totalOperatingCost={costReport?.summary?.totalOperatingCost}
          loading={costLoading}
          error={costError}
          onRetry={retryCosts}
        />
      </div>

      {/* Historical Financial Trend */}
      <FinancialTrendChart
        trends={costReport?.trends}
        canViewFinance={canViewFinance}
        loading={costLoading}
        error={costError}
        onRetry={retryCosts}
      />

      {/* Vehicle Performance Table */}
      {perfError && !perfReport && canViewFinance && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 p-4 flex items-center justify-between gap-3 text-xs text-rose-200">
          <span>Unable to load vehicle ROI &amp; profitability metrics ({perfError.message || 'server error'}).</span>
          <button
            type="button"
            onClick={retryPerf}
            className="px-2.5 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-100 font-medium shrink-0"
          >
            Retry ROI
          </button>
        </div>
      )}

      <VehiclePerformanceTable
        costVehicles={costReport?.vehicles}
        perfVehicles={perfReport?.vehicles}
        fuelVehicles={fuelReport?.vehicles}
        pagination={costReport?.pagination}
        sortBy={filters.sortBy}
        sortOrder={filters.sortOrder}
        canViewFinance={canViewFinance}
        periodLabel={periodLabel}
        loading={costLoading || perfLoading}
        onSort={setSort}
        onPageChange={setPage}
      />
    </div>
  );
};
