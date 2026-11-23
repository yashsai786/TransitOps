import { Router } from 'express';
import { getDashboardOverview } from '../controllers/dashboardController.js';
import { authenticateToken } from '../middleware/authMiddleware.js';
import { requirePermission } from '../middleware/rbacMiddleware.js';
import { PERMISSIONS } from '../config/roles.js';

const router = Router();

// All dashboard endpoints require authenticated JWT and dashboard:read permission
router.use(authenticateToken);
router.use(requirePermission(PERMISSIONS.DASHBOARD_READ));

router.get('/overview', getDashboardOverview);

export default router;
