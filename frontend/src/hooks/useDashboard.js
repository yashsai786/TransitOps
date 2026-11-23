import { useState, useEffect, useCallback, useRef } from 'react';
import { getDashboardOverview } from '../services/dashboardService.js';

/**
 * Reusable hook managing operational dashboard KPI fetching, manual refresh,
 * stale-request prevention, and unmount cleanup.
 */
export const useDashboard = () => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [refreshError, setRefreshError] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);

  const requestSeqRef = useRef(0);
  const abortControllerRef = useRef(null);
  const hasLoadedOnceRef = useRef(false);

  const fetchOverview = useCallback(async ({ isManualRefresh = false } = {}) => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    const seq = ++requestSeqRef.current;

    if (hasLoadedOnceRef.current || isManualRefresh) {
      setRefreshing(true);
      setRefreshError(null);
    } else {
      setLoading(true);
      setError(null);
    }

    try {
      const overview = await getDashboardOverview({ signal: controller.signal });

      if (seq !== requestSeqRef.current || controller.signal.aborted) {
        return;
      }

      setData(overview);
      setError(null);
      setRefreshError(null);
      setLastUpdated(overview?.generatedAt || new Date().toISOString());
      hasLoadedOnceRef.current = true;
    } catch (err) {
      if (err?.code === 'ERR_CANCELED' || controller.signal.aborted) {
        return;
      }
      if (seq !== requestSeqRef.current) {
        return;
      }

      if (hasLoadedOnceRef.current) {
        setRefreshError(err);
      } else {
        setError(err);
      }
    } finally {
      if (seq === requestSeqRef.current && !controller.signal.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    fetchOverview({ isManualRefresh: false });

    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [fetchOverview]);

  const refresh = useCallback(() => {
    return fetchOverview({ isManualRefresh: true });
  }, [fetchOverview]);

  return {
    data,
    loading,
    refreshing,
    error,
    refreshError,
    lastUpdated,
    refresh
  };
};
