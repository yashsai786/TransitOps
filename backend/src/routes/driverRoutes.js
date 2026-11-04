import { Router } from 'express';
import {
  getDrivers,
  getDriverById,
  createDriver,
  updateDriver,
  updateDriverStatus,
  deleteDriver
} from '../controllers/driverController.js';
import { authenticateToken } from '../middleware/authMiddleware.js';
import { requirePermission, requireAnyPermission } from '../middleware/rbacMiddleware.js';
import { PERMISSIONS } from '../config/roles.js';

const router = Router();

// All driver endpoints require authenticated JWT before authorization
router.use(authenticateToken);

router.get(
  '/',
  requireAnyPermission(
    PERMISSIONS.DRIVERS_READ,
    PERMISSIONS.DRIVERS_MANAGE,
    PERMISSIONS.DRIVERS_SAFETY_READ,
    PERMISSIONS.DRIVERS_COMPLIANCE_READ
  ),
  getDrivers
);

router.get(
  '/:id',
  requireAnyPermission(
    PERMISSIONS.DRIVERS_READ,
    PERMISSIONS.DRIVERS_MANAGE,
    PERMISSIONS.DRIVERS_SAFETY_READ,
    PERMISSIONS.DRIVERS_COMPLIANCE_READ
  ),
  getDriverById
);

router.post(
  '/',
  requirePermission(PERMISSIONS.DRIVERS_MANAGE),
  createDriver
);

router.put(
  '/:id',
  requirePermission(PERMISSIONS.DRIVERS_MANAGE),
  updateDriver
);

router.patch(
  '/:id/status',
  requirePermission(PERMISSIONS.DRIVERS_MANAGE),
  updateDriverStatus
);

router.delete(
  '/:id',
  requirePermission(PERMISSIONS.DRIVERS_MANAGE),
  deleteDriver
);

export default router;
