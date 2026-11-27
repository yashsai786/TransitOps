import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  getFuelEfficiency,
  getOperatingCosts,
  getVehiclePerformance
} from '../services/reportService.js';

const toLocalDateKey = (date = new Date()) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const getPresetDates = (preset) => {
  const now = new Date();
  if (preset === 'all') {
    return { startDate: '', endDate: '' };
  }
  if (preset === 'month') {
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    return {
      startDate: toLocalDateKey(startOfMonth),
      endDate: toLocalDateKey(now)
    };
  }
  const daysBack = preset === '7d' ? 6 : 29;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysBack);
  return {
    startDate: toLocalDateKey(start),
    endDate: toLocalDateKey(now)
  };
};

const validateDateRange = (startDate, endDate, preset) => {
  if (preset === 'all' && !startDate && !endDate) {
    return null;
  }
  if (!startDate || !endDate) {
    return 'Both start date and end date are required.';
  }
  if (startDate > endDate) {
    return 'Start date cannot be after end date.';
  }
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  const diffDays =
    Math.round((Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / (24 * 60 * 60 * 1000)) + 1;
  if (diffDays > 366) {
    return 'Reporting date range cannot exceed 365 days.';
  }
  return null;
};

const createDefaultFilters = () => {
  const { startDate, endDate } = getPresetDates('30d');
  return {
    preset: '30d',
    startDate,
    endDate,
    vehicleType: '',
    vehicleId: '',
    page: 1,
    limit: 10,
    sortBy: 'totalOperatingCost',
    sortOrder: 'desc'
  };
};

/**
 * Hook managing Financial Analytics & Reports data across three independent report endpoints
 * with debounced filtering, stale-request cancellation, and independent retry/error states.
 */
export const useAnalytics = ({ canViewFinance = false } = {}) => {
  const [filters, setFilters] = useState(createDefaultFilters);
  const filtersRef = useRef(filters);
  filtersRef.current = filters;

  const [vehicleOptions, setVehicleOptions] = useState([]);

  const [fuelReport, setFuelReport] = useState(null);
  const [fuelLoading, setFuelLoading] = useState(true);
  const [fuelError, setFuelError] = useState(null);

  const [costReport, setCostReport] = useState(null);
  const [costLoading, setCostLoading] = useState(true);
  const [costError, setCostError] = useState(null);

  const [perfReport, setPerfReport] = useState(null);
  const [perfLoading, setPerfLoading] = useState(canViewFinance);
  const [perfError, setPerfError] = useState(null);

  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);

  const fuelSeqRef = useRef(0);
  const fuelAbortRef = useRef(null);
  const costSeqRef = useRef(0);
  const costAbortRef = useRef(null);
  const perfSeqRef = useRef(0);
  const perfAbortRef = useRef(null);
  const hasLoadedOnceRef = useRef(false);

  const dateValidationError = useMemo(
    () => validateDateRange(filters.startDate, filters.endDate, filters.preset),
    [filters.startDate, filters.endDate, filters.preset]
  );

  const cacheUnfilteredVehicles = useCallback((rows) => {
    if (!Array.isArray(rows) || rows.length === 0) return;
    setVehicleOptions((prev) => {
      if (prev.length >= rows.length && filtersRef.current.vehicleType) {
        return prev;
      }
      if (!filtersRef.current.vehicleType && !filtersRef.current.vehicleId) {
        return rows.map((v) => ({
          vehicleId: v.vehicleId,
          registrationNumber: v.registrationNumber,
          model: v.model,
          type: v.type
        }));
      }
      return prev;
    });
  }, []);

  const fetchFuel = useCallback(async ({ isManualRefresh = false } = {}) => {
    const f = filtersRef.current;
    if (validateDateRange(f.startDate, f.endDate, f.preset)) return;

    fuelAbortRef.current?.abort();
    const controller = new AbortController();
    fuelAbortRef.current = controller;
    const seq = ++fuelSeqRef.current;

    if (!hasLoadedOnceRef.current && !isManualRefresh) {
      setFuelLoading(true);
    }
    setFuelError(null);

    try {
      const data = await getFuelEfficiency(
        {
          vehicleType: f.vehicleType,
          vehicleId: f.vehicleId,
          startDate: f.startDate,
          endDate: f.endDate,
          page: 1,
          limit: 50,
          sortBy: 'fuelEfficiency',
          sortOrder: 'desc'
        },
        { signal: controller.signal }
      );

      if (seq !== fuelSeqRef.current || controller.signal.aborted) return;
      setFuelReport(data);
      cacheUnfilteredVehicles(data?.vehicles);
      setLastUpdated(data?.generatedAt || new Date().toISOString());
      hasLoadedOnceRef.current = true;
    } catch (err) {
      if (err?.code === 'ERR_CANCELED' || controller.signal.aborted) return;
      if (seq === fuelSeqRef.current) setFuelError(err);
    } finally {
      if (seq === fuelSeqRef.current && !controller.signal.aborted) {
        setFuelLoading(false);
      }
    }
  }, [cacheUnfilteredVehicles]);

  const fetchCosts = useCallback(async ({ isManualRefresh = false } = {}) => {
    const f = filtersRef.current;
    if (validateDateRange(f.startDate, f.endDate, f.preset)) return;

    costAbortRef.current?.abort();
    const controller = new AbortController();
    costAbortRef.current = controller;
    const seq = ++costSeqRef.current;

    if (!hasLoadedOnceRef.current && !isManualRefresh) {
      setCostLoading(true);
    }
    setCostError(null);

    try {
      const data = await getOperatingCosts(
        {
          vehicleType: f.vehicleType,
          vehicleId: f.vehicleId,
          startDate: f.startDate,
          endDate: f.endDate,
          page: f.page,
          limit: f.limit,
          sortBy: f.sortBy,
          sortOrder: f.sortOrder
        },
        { signal: controller.signal }
      );

      if (seq !== costSeqRef.current || controller.signal.aborted) return;
      setCostReport(data);
      cacheUnfilteredVehicles(data?.vehicles);
      setLastUpdated(data?.generatedAt || new Date().toISOString());
      hasLoadedOnceRef.current = true;
    } catch (err) {
      if (err?.code === 'ERR_CANCELED' || controller.signal.aborted) return;
      if (seq === costSeqRef.current) setCostError(err);
    } finally {
      if (seq === costSeqRef.current && !controller.signal.aborted) {
        setCostLoading(false);
      }
    }
  }, [cacheUnfilteredVehicles]);

  const fetchPerf = useCallback(
    async ({ isManualRefresh = false } = {}) => {
      if (!canViewFinance) {
        setPerfReport(null);
        setPerfLoading(false);
        return;
      }

      const f = filtersRef.current;
      if (validateDateRange(f.startDate, f.endDate, f.preset)) return;

      perfAbortRef.current?.abort();
      const controller = new AbortController();
      perfAbortRef.current = controller;
      const seq = ++perfSeqRef.current;

      if (!hasLoadedOnceRef.current && !isManualRefresh) {
        setPerfLoading(true);
      }
      setPerfError(null);

      try {
        const data = await getVehiclePerformance(
          {
            vehicleType: f.vehicleType,
            vehicleId: f.vehicleId,
            startDate: f.startDate,
            endDate: f.endDate,
            page: f.page,
            limit: f.limit,
            sortBy: f.sortBy,
            sortOrder: f.sortOrder
          },
          { signal: controller.signal }
        );

        if (seq !== perfSeqRef.current || controller.signal.aborted) return;
        setPerfReport(data);
        setLastUpdated(data?.generatedAt || new Date().toISOString());
        hasLoadedOnceRef.current = true;
      } catch (err) {
        if (err?.code === 'ERR_CANCELED' || controller.signal.aborted) return;
        if (seq === perfSeqRef.current) setPerfError(err);
      } finally {
        if (seq === perfSeqRef.current && !controller.signal.aborted) {
          setPerfLoading(false);
        }
      }
    },
    [canViewFinance]
  );

  // Fetch fuel efficiency when scope filters change
  useEffect(() => {
    if (dateValidationError) return undefined;
    const delay = hasLoadedOnceRef.current ? 150 : 0;
    const timer = setTimeout(() => {
      fetchFuel();
    }, delay);

    return () => {
      clearTimeout(timer);
      fuelAbortRef.current?.abort();
    };
  }, [
    filters.vehicleType,
    filters.vehicleId,
    filters.startDate,
    filters.endDate,
    filters.preset,
    dateValidationError,
    fetchFuel
  ]);

  // Fetch operating costs & vehicle performance when scope, sort, or page changes
  useEffect(() => {
    if (dateValidationError) return undefined;
    const delay = hasLoadedOnceRef.current ? 150 : 0;
    const timer = setTimeout(() => {
      fetchCosts();
      fetchPerf();
    }, delay);

    return () => {
      clearTimeout(timer);
      costAbortRef.current?.abort();
      perfAbortRef.current?.abort();
    };
  }, [
    filters.vehicleType,
    filters.vehicleId,
    filters.startDate,
    filters.endDate,
    filters.preset,
    filters.page,
    filters.limit,
    filters.sortBy,
    filters.sortOrder,
    dateValidationError,
    fetchCosts,
    fetchPerf
  ]);

  const setVehicleType = useCallback((vehicleType) => {
    setFilters((prev) => ({ ...prev, vehicleType, vehicleId: '', page: 1 }));
  }, []);

  const setVehicleId = useCallback((vehicleId) => {
    setFilters((prev) => ({ ...prev, vehicleId, page: 1 }));
  }, []);

  const applyPreset = useCallback((preset) => {
    if (preset === 'custom') {
      setFilters((prev) => ({ ...prev, preset: 'custom', page: 1 }));
      return;
    }
    const { startDate, endDate } = getPresetDates(preset);
    setFilters((prev) => ({ ...prev, preset, startDate, endDate, page: 1 }));
  }, []);

  const setCustomDateRange = useCallback((startDate, endDate) => {
    setFilters((prev) => ({ ...prev, preset: 'custom', startDate, endDate, page: 1 }));
  }, []);

  const setSort = useCallback((sortBy) => {
    setFilters((prev) => ({
      ...prev,
      sortBy,
      sortOrder: prev.sortBy === sortBy && prev.sortOrder === 'desc' ? 'asc' : 'desc',
      page: 1
    }));
  }, []);

  const setPage = useCallback((page) => {
    setFilters((prev) => ({ ...prev, page }));
  }, []);

  const resetFilters = useCallback(() => {
    setFilters(createDefaultFilters());
  }, []);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.allSettled([
      fetchFuel({ isManualRefresh: true }),
      fetchCosts({ isManualRefresh: true }),
      fetchPerf({ isManualRefresh: true })
    ]);
    setRefreshing(false);
  }, [fetchFuel, fetchCosts, fetchPerf]);

  const hasActiveFilters = Boolean(
    filters.vehicleType || filters.vehicleId || filters.preset !== '30d'
  );

  return {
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
    retryFuel: () => fetchFuel({ isManualRefresh: true }),
    costReport,
    costLoading,
    costError,
    retryCosts: () => fetchCosts({ isManualRefresh: true }),
    perfReport,
    perfLoading,
    perfError,
    retryPerf: () => fetchPerf({ isManualRefresh: true })
  };
};
