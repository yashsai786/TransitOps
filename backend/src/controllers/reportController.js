import * as reportService from '../services/reportService.js';

/**
 * GET /api/reports/fuel-efficiency
 * Return vehicle-wise, fleet-wide, and historical trend fuel efficiency metrics
 * along with independent fuel purchase summary when authorized.
 */
export const getFuelEfficiencyReport = async (req, res, next) => {
  try {
    const userPermissions = Array.isArray(req.user?.permissions) ? req.user.permissions : [];
    const report = await reportService.getFuelEfficiencyReport(userPermissions, {
      vehicleId: req.query?.vehicleId,
      vehicleType: req.query?.vehicleType,
      startDate: req.query?.startDate,
      endDate: req.query?.endDate,
      page: req.query?.page,
      limit: req.query?.limit,
      sortBy: req.query?.sortBy,
      sortOrder: req.query?.sortOrder
    });

    res.status(200).json({
      success: true,
      data: report
    });
  } catch (error) {
    next(error);
  }
};
