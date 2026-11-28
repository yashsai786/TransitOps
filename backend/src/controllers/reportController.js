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

/**
 * GET /api/reports/operating-costs
 * Return operational expenditure breakdown, reconciliation status, cost per km, and financial trends.
 */
export const getOperatingCostsReport = async (req, res, next) => {
  try {
    const userPermissions = Array.isArray(req.user?.permissions) ? req.user.permissions : [];
    const report = await reportService.getOperatingCostsReport(userPermissions, {
      vehicleId: req.query?.vehicleId,
      vehicleType: req.query?.vehicleType,
      startDate: req.query?.startDate,
      endDate: req.query?.endDate,
      granularity: req.query?.granularity,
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

/**
 * GET /api/reports/vehicle-performance
 * Return vehicle-wise and fleet-wide ROI, operating surplus/margin, and data completeness metrics.
 */
export const getVehiclePerformanceReport = async (req, res, next) => {
  try {
    const userPermissions = Array.isArray(req.user?.permissions) ? req.user.permissions : [];
    const report = await reportService.getVehiclePerformanceReport(userPermissions, {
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

/**
 * GET /api/reports/export?reportType=fuel-efficiency|operating-costs|vehicle-performance
 * Stream sanitized UTF-8 CSV download for the complete filtered dataset.
 */
export const exportReport = async (req, res, next) => {
  try {
    const userPermissions = Array.isArray(req.user?.permissions) ? req.user.permissions : [];
    const { filename, csv } = await reportService.exportReportCsv(userPermissions, {
      reportType: req.query?.reportType,
      vehicleId: req.query?.vehicleId,
      vehicleType: req.query?.vehicleType,
      startDate: req.query?.startDate,
      endDate: req.query?.endDate,
      sortBy: req.query?.sortBy,
      sortOrder: req.query?.sortOrder
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(csv);
  } catch (error) {
    next(error);
  }
};
