import { Router } from 'express';
import {
  getFuelLogs,
  getFuelLogById,
  createFuelLog,
  updateFuelLog,
  deleteFuelLog
} from '../controllers/fuelController.js';
import { authenticateToken } from '../middleware/authMiddleware.js';
import { requirePermission, requireAnyPermission } from '../middleware/rbacMiddleware.js';
import { PERMISSIONS } from '../config/roles.js';

const router = Router();

// All fuel endpoints require authenticated JWT before authorization
router.use(authenticateToken);

router.get(
  '/',
  requireAnyPermission(
    PERMISSIONS.FUEL_READ,
    PERMISSIONS.FUEL_MANAGE,
    PERMISSIONS.FINANCE_READ
  ),
  getFuelLogs
);

router.get(
  '/:id',
  requireAnyPermission(
    PERMISSIONS.FUEL_READ,
    PERMISSIONS.FUEL_MANAGE,
    PERMISSIONS.FINANCE_READ
  ),
  getFuelLogById
);

router.post(
  '/',
  requirePermission(PERMISSIONS.FUEL_MANAGE),
  createFuelLog
);

router.put(
  '/:id',
  requirePermission(PERMISSIONS.FUEL_MANAGE),
  updateFuelLog
);

router.delete(
  '/:id',
  requirePermission(PERMISSIONS.FUEL_MANAGE),
  deleteFuelLog
);

export default router;
