import * as dashboardService from '../services/dashboardService.js';

/**
 * GET /api/dashboard/overview
 * Return real-time MongoDB-aggregated operational KPIs scoped to the caller's RBAC permissions.
 */
export const getDashboardOverview = async (req, res, next) => {
  try {
    const userPermissions = Array.isArray(req.user?.permissions) ? req.user.permissions : [];
    const overview = await dashboardService.getDashboardOverview(userPermissions);

    res.status(200).json({
      success: true,
      data: overview
    });
  } catch (error) {
    next(error);
  }
};
