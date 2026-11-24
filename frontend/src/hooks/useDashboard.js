import { useState, useEffect, useCallback, useRef } from 'react';
import {
  getDashboardOverview,
  getDashboardActivity,
  getDashboardAlerts
} from '../services/dashboardService.js';

/**
 * Reusable hook managing operational dashboard KPIs, recent activity, and operational alerts
 * with independent loading/error states, stale-request prevention, and unmount cleanup.
 */
export const useDashboard = () => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [refreshError, setRefreshError] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);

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
  const hasLoadedOnceRef = useRef(false);

  const activitySeqRef = useRef(0);
  const activityAbortRef = useRef(null);

  const alertsSeqRef = useRef(0);
  const alertsAbortRef = useRef(null);

  const fetchOverview = useCallback(async ({ isManualRefresh = false } = {}) => {
    if (overviewAbortRef.current) {
      overviewAbortRef.current.abort();
    }

    const controller = new AbortController();
    overviewAbortRef.current = controller;
    const seq = ++overviewSeqRef.current;

    if (hasLoadedOnceRef.current || isManualRefresh) {
      setRefreshing(true);
      setRefreshError(null);
    } else {
      setLoading(true);
      setError(null);
    }

    try {
      const overview = await getDashboardOverview({ signal: controller.signal });

      if (seq !== overviewSeqRef.current || controller.signal.aborted) {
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
      if (seq !== overviewSeqRef.current) {
        return;
      }

      if (hasLoadedOnceRef.current) {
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
  }, []);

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

  useEffect(() => {
    fetchOverview({ isManualRefresh: false });
    fetchActivity();
    fetchAlerts();

    return () => {
      overviewAbortRef.current?.abort();
      activityAbortRef.current?.abort();
      alertsAbortRef.current?.abort();
    };
  }, [fetchOverview, fetchActivity, fetchAlerts]);

  const refresh = useCallback(() => {
    fetchOverview({ isManualRefresh: true });
    fetchActivity();
    fetchAlerts();
  }, [fetchOverview, fetchActivity, fetchAlerts]);

  return {
    data,
    loading,
    refreshing,
    error,
    refreshError,
    lastUpdated,
    refresh,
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
