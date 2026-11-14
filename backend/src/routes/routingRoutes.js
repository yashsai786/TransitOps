import { Router } from 'express';
import { geocodeLocation, calculateRoute } from '../controllers/routingController.js';
import { authenticateToken } from '../middleware/authMiddleware.js';
import { requireAnyPermission } from '../middleware/rbacMiddleware.js';
import { PERMISSIONS } from '../config/roles.js';

const router = Router();

// All routing and geocoding endpoints require authenticated JWT before authorization
router.use(authenticateToken);

router.get(
  '/geocode',
  requireAnyPermission(
    PERMISSIONS.TRIPS_CREATE,
    PERMISSIONS.TRIPS_UPDATE,
    PERMISSIONS.TRIPS_DISPATCH,
    PERMISSIONS.TRIPS_MANAGE
  ),
  geocodeLocation
);

router.post(
  '/calculate',
  requireAnyPermission(
    PERMISSIONS.TRIPS_CREATE,
    PERMISSIONS.TRIPS_UPDATE,
    PERMISSIONS.TRIPS_DISPATCH,
    PERMISSIONS.TRIPS_MANAGE
  ),
  calculateRoute
);

export default router;
