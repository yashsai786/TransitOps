import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  getDashboardOverview,
  getDashboardCharts,
  getDashboardActivity,
  getDashboardAlerts
} from '../services/dashboardService.js';

const toLocalDateKey = (date = new Date()) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const getPresetDates = (preset) => {
  const end = new Date();
  const daysBack = preset === '7d' ? 6 : 29;
  const start = new Date(end.getFullYear(), end.getMonth(), end.getDate() - daysBack);
  return {
    startDate: toLocalDateKey(start),
    endDate: toLocalDateKey(end)
  };
};

const validateDateRange = (startDate, endDate) => {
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
    return 'Date range cannot exceed 365 days.';
  }
  return null;
};

const createDefaultFilters = () => {
  const { startDate, endDate } = getPresetDates('30d');
  return {
    vehicleType: '',
    vehicleId: '',
    preset: '30d',
    startDate,
    endDate,
    granularity: 'auto'
  };
};

/**
 * Reusable hook managing operational dashboard KPIs, filtered charts, recent activity,
 * and operational alerts with independent loading/error states, debounced filtering,
 * stale-request prevention, and unmount cleanup.
 */
export const useDashboard = () => {
  const [filters, setFilters] = useState(createDefaultFilters);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [refreshError, setRefreshError] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);

  const [charts, setCharts] = useState(null);
  const [chartsLoading, setChartsLoading] = useState(true);
  const [chartsRefreshing, setChartsRefreshing] = useState(false);
  const [chartsError, setChartsError] = useState(null);

  const [activities, setActivities] = useState([]);
  const [activityLoading, setActivityLoading] = useState(true);
  const [activityError, setActivityError] = useState(null);

  const [alerts, setAlerts] = useState([]);
  const [alertCountsBySeverity, setAlertCountsBySeverity] = useState({
    critical: 0,
    warning: 0,
    information: 0
  });
  const [alertsLoading, setAlertsLoading] = useState(true);
  const [alertsError, setAlertsError] = useState(null);

  const overviewSeqRef = useRef(0);
  const overviewAbortRef = useRef(null);
  const hasLoadedOverviewRef = useRef(false);

  const chartsSeqRef = useRef(0);
  const chartsAbortRef = useRef(null);
  const hasLoadedChartsRef = useRef(false);

  const activitySeqRef = useRef(0);
  const activityAbortRef = useRef(null);

  const alertsSeqRef = useRef(0);
  const alertsAbortRef = useRef(null);

  const filtersRef = useRef(filters);
  filtersRef.current = filters;

  const dateValidationError = useMemo(
    () => validateDateRange(filters.startDate, filters.endDate),
    [filters.startDate, filters.endDate]
  );

  const fetchOverview = useCallback(
    async ({ isManualRefresh = false, fleetFilters } = {}) => {
      const targetFilters = fleetFilters || filtersRef.current;
      if (overviewAbortRef.current) {
        overviewAbortRef.current.abort();
      }

      const controller = new AbortController();
      overviewAbortRef.current = controller;
      const seq = ++overviewSeqRef.current;

      if (hasLoadedOverviewRef.current || isManualRefresh) {
        setRefreshing(true);
        setRefreshError(null);
      } else {
        setLoading(true);
        setError(null);
      }

      try {
        const overview = await getDashboardOverview(
          {
            vehicleType: targetFilters.vehicleType,
            vehicleId: targetFilters.vehicleId
          },
          { signal: controller.signal }
        );

        if (seq !== overviewSeqRef.current || controller.signal.aborted) {
          return;
        }

        setData(overview);
        setError(null);
        setRefreshError(null);
        setLastUpdated(overview?.generatedAt || new Date().toISOString());
        hasLoadedOverviewRef.current = true;
      } catch (err) {
        if (err?.code === 'ERR_CANCELED' || controller.signal.aborted) {
          return;
        }
        if (seq !== overviewSeqRef.current) {
          return;
        }

        if (hasLoadedOverviewRef.current) {
          setRefreshError(err);
        } else {
          setError(err);
        }
      } finally {
        if (seq === overviewSeqRef.current && !controller.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    []
  );

  const fetchCharts = useCallback(
    async ({ isManualRefresh = false, activeFilters } = {}) => {
      const targetFilters = activeFilters || filtersRef.current;
      const rangeErr = validateDateRange(targetFilters.startDate, targetFilters.endDate);
      if (rangeErr) {
        return;
      }

      if (chartsAbortRef.current) {
        chartsAbortRef.current.abort();
      }

      const controller = new AbortController();
      chartsAbortRef.current = controller;
      const seq = ++chartsSeqRef.current;

      if (hasLoadedChartsRef.current || isManualRefresh) {
        setChartsRefreshing(true);
      } else {
        setChartsLoading(true);
      }
      setChartsError(null);

      try {
        const result = await getDashboardCharts(
          {
            vehicleType: targetFilters.vehicleType,
            vehicleId: targetFilters.vehicleId,
            startDate: targetFilters.startDate,
            endDate: targetFilters.endDate,
            granularity: targetFilters.granularity
          },
          { signal: controller.signal }
        );

        if (seq !== chartsSeqRef.current || controller.signal.aborted) {
          return;
        }

        setCharts(result);
        setChartsError(null);
        hasLoadedChartsRef.current = true;
      } catch (err) {
        if (err?.code === 'ERR_CANCELED' || controller.signal.aborted) {
          return;
        }
        if (seq !== chartsSeqRef.current) {
          return;
        }
        setChartsError(err);
      } finally {
        if (seq === chartsSeqRef.current && !controller.signal.aborted) {
          setChartsLoading(false);
          setChartsRefreshing(false);
        }
      }
    },
    []
  );

  const fetchActivity = useCallback(async () => {
    if (activityAbortRef.current) {
      activityAbortRef.current.abort();
    }

    const controller = new AbortController();
    activityAbortRef.current = controller;
    const seq = ++activitySeqRef.current;

    setActivityLoading(true);
    setActivityError(null);

    try {
      const result = await getDashboardActivity({ limit: 10 }, { signal: controller.signal });
      if (seq !== activitySeqRef.current || controller.signal.aborted) {
        return;
      }
      setActivities(Array.isArray(result?.activities) ? result.activities : []);
    } catch (err) {
      if (err?.code === 'ERR_CANCELED' || controller.signal.aborted) {
        return;
      }
      if (seq === activitySeqRef.current) {
        setActivityError(err);
      }
    } finally {
      if (seq === activitySeqRef.current && !controller.signal.aborted) {
        setActivityLoading(false);
      }
    }
  }, []);

  const fetchAlerts = useCallback(async () => {
    if (alertsAbortRef.current) {
      alertsAbortRef.current.abort();
    }

    const controller = new AbortController();
    alertsAbortRef.current = controller;
    const seq = ++alertsSeqRef.current;

    setAlertsLoading(true);
    setAlertsError(null);

    try {
      const result = await getDashboardAlerts({ limit: 20 }, { signal: controller.signal });
      if (seq !== alertsSeqRef.current || controller.signal.aborted) {
        return;
      }
      setAlerts(Array.isArray(result?.alerts) ? result.alerts : []);
      setAlertCountsBySeverity(
        result?.countsBySeverity || { critical: 0, warning: 0, information: 0 }
      );
    } catch (err) {
      if (err?.code === 'ERR_CANCELED' || controller.signal.aborted) {
        return;
      }
      if (seq === alertsSeqRef.current) {
        setAlertsError(err);
      }
    } finally {
      if (seq === alertsSeqRef.current && !controller.signal.aborted) {
        setAlertsLoading(false);
      }
    }
  }, []);

  // Fetch activity and alerts once on mount
  useEffect(() => {
    fetchActivity();
    fetchAlerts();

    return () => {
      activityAbortRef.current?.abort();
      alertsAbortRef.current?.abort();
    };
  }, [fetchActivity, fetchAlerts]);

  // Fetch overview when vehicleType or vehicleId changes (debounced after initial load)
  useEffect(() => {
    const delay = hasLoadedOverviewRef.current ? 150 : 0;
    const timer = setTimeout(() => {
      fetchOverview({
        isManualRefresh: false,
        fleetFilters: {
          vehicleType: filtersRef.current.vehicleType,
          vehicleId: filtersRef.current.vehicleId
        }
      });
    }, delay);

    return () => {
      clearTimeout(timer);
      overviewAbortRef.current?.abort();
    };
  }, [filters.vehicleType, filters.vehicleId, fetchOverview]);

  // Fetch charts when any filter changes (debounced after initial load)
  useEffect(() => {
    if (dateValidationError) {
      return undefined;
    }
    const delay = hasLoadedChartsRef.current ? 150 : 0;
    const timer = setTimeout(() => {
      fetchCharts({ isManualRefresh: false, activeFilters: filtersRef.current });
    }, delay);

    return () => {
      clearTimeout(timer);
      chartsAbortRef.current?.abort();
    };
  }, [
    filters.vehicleType,
    filters.vehicleId,
    filters.startDate,
    filters.endDate,
    filters.granularity,
    dateValidationError,
    fetchCharts
  ]);

  const setVehicleType = useCallback((vehicleType) => {
    setFilters((prev) => ({
      ...prev,
      vehicleType,
      vehicleId: ''
    }));
  }, []);

  const setVehicleId = useCallback((vehicleId) => {
    setFilters((prev) => ({
      ...prev,
      vehicleId
    }));
  }, []);

  const applyPreset = useCallback((preset) => {
    if (preset === 'custom') {
      setFilters((prev) => ({ ...prev, preset: 'custom' }));
      return;
    }
    const { startDate, endDate } = getPresetDates(preset);
    setFilters((prev) => ({
      ...prev,
      preset,
      startDate,
      endDate
    }));
  }, []);

  const setCustomDateRange = useCallback((startDate, endDate) => {
    setFilters((prev) => ({
      ...prev,
      preset: 'custom',
      startDate,
      endDate
    }));
  }, []);

  const setGranularity = useCallback((granularity) => {
    setFilters((prev) => ({
      ...prev,
      granularity
    }));
  }, []);

  const resetFilters = useCallback(() => {
    setFilters(createDefaultFilters());
  }, []);

  const refresh = useCallback(() => {
    fetchOverview({ isManualRefresh: true, fleetFilters: filters });
    fetchCharts({ isManualRefresh: true, activeFilters: filters });
    fetchActivity();
    fetchAlerts();
  }, [fetchOverview, fetchCharts, fetchActivity, fetchAlerts, filters]);

  const retryCharts = useCallback(() => {
    fetchCharts({ isManualRefresh: true, activeFilters: filters });
  }, [fetchCharts, filters]);

  const hasActiveFilters = Boolean(
    filters.vehicleType || filters.vehicleId || filters.preset !== '30d' || filters.granularity !== 'auto'
  );

  return {
    data,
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
    retryActivity: fetchActivity,
    alerts,
    alertCountsBySeverity,
    alertsLoading,
    alertsError,
    retryAlerts: fetchAlerts
  };
};
