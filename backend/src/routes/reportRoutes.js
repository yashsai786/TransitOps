import { Router } from 'express';
import { getFuelEfficiencyReport } from '../controllers/reportController.js';
import { authenticateToken } from '../middleware/authMiddleware.js';
import { requirePermission } from '../middleware/rbacMiddleware.js';
import { PERMISSIONS } from '../config/roles.js';

const router = Router();

// All report endpoints require authenticated JWT and reports:read permission
router.use(authenticateToken);
router.use(requirePermission(PERMISSIONS.REPORTS_READ));

router.get('/fuel-efficiency', getFuelEfficiencyReport);

export default router;
