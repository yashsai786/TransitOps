import { Router } from 'express';
import {
  getTrips,
  getEligibleVehicles,
  getEligibleDrivers,
  getTripById,
  createTrip,
  updateTrip,
  dispatchTrip,
  completeTrip,
  cancelTrip,
  deleteTrip
} from '../controllers/tripController.js';
import { authenticateToken } from '../middleware/authMiddleware.js';
import { requirePermission, requireAnyPermission } from '../middleware/rbacMiddleware.js';
import { PERMISSIONS } from '../config/roles.js';

const router = Router();

// All trip endpoints require authenticated JWT before authorization
router.use(authenticateToken);

// Static resource lookup routes must be registered before dynamic /:id routes
router.get(
  '/eligible-vehicles',
  requireAnyPermission(
    PERMISSIONS.TRIPS_CREATE,
    PERMISSIONS.TRIPS_DISPATCH,
    PERMISSIONS.TRIPS_MANAGE
  ),
  getEligibleVehicles
);

router.get(
  '/eligible-drivers',
  requireAnyPermission(
    PERMISSIONS.TRIPS_CREATE,
    PERMISSIONS.TRIPS_DISPATCH,
    PERMISSIONS.TRIPS_MANAGE
  ),
  getEligibleDrivers
);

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

router.patch(
  '/:id/dispatch',
  requireAnyPermission(PERMISSIONS.TRIPS_DISPATCH, PERMISSIONS.TRIPS_MANAGE),
  dispatchTrip
);

router.patch(
  '/:id/complete',
  requireAnyPermission(PERMISSIONS.TRIPS_UPDATE, PERMISSIONS.TRIPS_MANAGE),
  completeTrip
);

router.patch(
  '/:id/cancel',
  requireAnyPermission(PERMISSIONS.TRIPS_UPDATE, PERMISSIONS.TRIPS_MANAGE),
  cancelTrip
);

router.delete(
  '/:id',
  requirePermission(PERMISSIONS.TRIPS_MANAGE),
  deleteTrip
);

export default router;
