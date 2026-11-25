import * as dashboardService from '../services/dashboardService.js';

/**
 * GET /api/dashboard/overview
 * Return real-time MongoDB-aggregated operational KPIs scoped to the caller's RBAC permissions.
 */
export const getDashboardOverview = async (req, res, next) => {
  try {
    const userPermissions = Array.isArray(req.user?.permissions) ? req.user.permissions : [];
    const overview = await dashboardService.getDashboardOverview(userPermissions, {
      vehicleType: req.query?.vehicleType,
      vehicleId: req.query?.vehicleId
    });

    res.status(200).json({
      success: true,
      data: overview
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/dashboard/activity?limit=10
 * Return recent operational activity derived from reliable stored timestamps.
 */
export const getDashboardActivity = async (req, res, next) => {
  try {
    const userPermissions = Array.isArray(req.user?.permissions) ? req.user.permissions : [];
    const activity = await dashboardService.getDashboardActivity(
      userPermissions,
      req.query?.limit
    );

    res.status(200).json({
      success: true,
      count: activity.count,
      data: activity
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/dashboard/alerts?limit=20
 * Return actionable operational alerts filtered by caller permissions.
 */
export const getDashboardAlerts = async (req, res, next) => {
  try {
    const userPermissions = Array.isArray(req.user?.permissions) ? req.user.permissions : [];
    const alerts = await dashboardService.getDashboardAlerts(
      userPermissions,
      req.query?.limit
    );

    res.status(200).json({
      success: true,
      count: alerts.alerts.length,
      data: alerts
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/dashboard/charts
 * Return filtered fleet status, utilization, vehicle type, and historical trip activity chart datasets.
 */
export const getDashboardCharts = async (req, res, next) => {
  try {
    const userPermissions = Array.isArray(req.user?.permissions) ? req.user.permissions : [];
    const charts = await dashboardService.getDashboardCharts(userPermissions, {
      vehicleType: req.query?.vehicleType,
      vehicleId: req.query?.vehicleId,
      startDate: req.query?.startDate,
      endDate: req.query?.endDate,
      granularity: req.query?.granularity
    });

    res.status(200).json({
      success: true,
      data: charts
    });
  } catch (error) {
    next(error);
  }
};
