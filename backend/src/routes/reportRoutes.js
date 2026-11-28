import { Router } from 'express';
import {
  getFuelEfficiencyReport,
  getOperatingCostsReport,
  getVehiclePerformanceReport,
  exportReport
} from '../controllers/reportController.js';
import { authenticateToken } from '../middleware/authMiddleware.js';
import { requirePermission, requireAnyPermission } from '../middleware/rbacMiddleware.js';
import { PERMISSIONS } from '../config/roles.js';

const router = Router();

// All report endpoints require authenticated JWT and reports:read permission
router.use(authenticateToken);
router.use(requirePermission(PERMISSIONS.REPORTS_READ));

router.get('/fuel-efficiency', getFuelEfficiencyReport);
router.get(
  '/operating-costs',
  requireAnyPermission(PERMISSIONS.FINANCE_READ, PERMISSIONS.EXPENSES_READ, PERMISSIONS.FUEL_READ),
  getOperatingCostsReport
);
router.get(
  '/vehicle-performance',
  requirePermission(PERMISSIONS.FINANCE_READ),
  getVehiclePerformanceReport
);
router.get('/export', exportReport);

export default router;
