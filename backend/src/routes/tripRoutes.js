import { Router } from 'express';
import {
  getTrips,
  getTripById,
  createTrip,
  updateTrip,
  deleteTrip
} from '../controllers/tripController.js';
import { authenticateToken } from '../middleware/authMiddleware.js';
import { requirePermission, requireAnyPermission } from '../middleware/rbacMiddleware.js';
import { PERMISSIONS } from '../config/roles.js';

const router = Router();

// All trip endpoints require authenticated JWT before authorization
router.use(authenticateToken);

router.get(
  '/',
  requireAnyPermission(PERMISSIONS.TRIPS_READ, PERMISSIONS.TRIPS_MANAGE),
  getTrips
);

router.get(
  '/:id',
  requireAnyPermission(PERMISSIONS.TRIPS_READ, PERMISSIONS.TRIPS_MANAGE),
  getTripById
);

router.post(
  '/',
  requireAnyPermission(PERMISSIONS.TRIPS_CREATE, PERMISSIONS.TRIPS_MANAGE),
  createTrip
);

router.put(
  '/:id',
  requireAnyPermission(PERMISSIONS.TRIPS_UPDATE, PERMISSIONS.TRIPS_MANAGE),
  updateTrip
);

router.delete(
  '/:id',
  requirePermission(PERMISSIONS.TRIPS_MANAGE),
  deleteTrip
);

export default router;
