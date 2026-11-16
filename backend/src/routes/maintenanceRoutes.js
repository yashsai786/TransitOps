import { Router } from 'express';
import {
  getMaintenanceLogs,
  getMaintenanceLogById,
  createMaintenanceLog,
  updateMaintenanceLog,
  deleteMaintenanceLog
} from '../controllers/maintenanceController.js';
import { authenticateToken } from '../middleware/authMiddleware.js';
import { requirePermission, requireAnyPermission } from '../middleware/rbacMiddleware.js';
import { PERMISSIONS } from '../config/roles.js';

const router = Router();

// All maintenance endpoints require authenticated JWT before authorization
router.use(authenticateToken);

router.get(
  '/',
  requireAnyPermission(PERMISSIONS.MAINTENANCE_READ, PERMISSIONS.MAINTENANCE_MANAGE),
  getMaintenanceLogs
);

router.get(
  '/:id',
  requireAnyPermission(PERMISSIONS.MAINTENANCE_READ, PERMISSIONS.MAINTENANCE_MANAGE),
  getMaintenanceLogById
);

router.post(
  '/',
  requirePermission(PERMISSIONS.MAINTENANCE_MANAGE),
  createMaintenanceLog
);

router.put(
  '/:id',
  requirePermission(PERMISSIONS.MAINTENANCE_MANAGE),
  updateMaintenanceLog
);

router.delete(
  '/:id',
  requirePermission(PERMISSIONS.MAINTENANCE_MANAGE),
  deleteMaintenanceLog
);

export default router;
