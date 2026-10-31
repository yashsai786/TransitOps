import { Router } from 'express';
import {
  getVehicles,
  getVehicleById,
  createVehicle,
  updateVehicle,
  retireVehicle,
  deleteVehicle
} from '../controllers/vehicleController.js';
import { authenticateToken } from '../middleware/authMiddleware.js';
import { requirePermission, requireAnyPermission } from '../middleware/rbacMiddleware.js';
import { PERMISSIONS } from '../config/roles.js';

const router = Router();

// All vehicle registry endpoints require authenticated JWT before authorization
router.use(authenticateToken);

router.get(
  '/',
  requireAnyPermission(PERMISSIONS.VEHICLES_READ, PERMISSIONS.VEHICLES_MANAGE),
  getVehicles
);

router.get(
  '/:id',
  requireAnyPermission(PERMISSIONS.VEHICLES_READ, PERMISSIONS.VEHICLES_MANAGE),
  getVehicleById
);

router.post(
  '/',
  requirePermission(PERMISSIONS.VEHICLES_MANAGE),
  createVehicle
);

router.put(
  '/:id',
  requirePermission(PERMISSIONS.VEHICLES_MANAGE),
  updateVehicle
);

router.patch(
  '/:id/retire',
  requirePermission(PERMISSIONS.VEHICLES_MANAGE),
  retireVehicle
);

router.delete(
  '/:id',
  requirePermission(PERMISSIONS.VEHICLES_MANAGE),
  deleteVehicle
);

export default router;
