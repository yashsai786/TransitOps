import { Router } from 'express';
import {
  getExpenses,
  getExpenseById,
  createExpense,
  updateExpense,
  deleteExpense
} from '../controllers/expenseController.js';
import { authenticateToken } from '../middleware/authMiddleware.js';
import { requirePermission, requireAnyPermission } from '../middleware/rbacMiddleware.js';
import { PERMISSIONS } from '../config/roles.js';

const router = Router();

// All operational expense endpoints require authenticated JWT before authorization
router.use(authenticateToken);

router.get(
  '/',
  requireAnyPermission(
    PERMISSIONS.EXPENSES_READ,
    PERMISSIONS.EXPENSES_MANAGE,
    PERMISSIONS.FINANCE_READ
  ),
  getExpenses
);

router.get(
  '/:id',
  requireAnyPermission(
    PERMISSIONS.EXPENSES_READ,
    PERMISSIONS.EXPENSES_MANAGE,
    PERMISSIONS.FINANCE_READ
  ),
  getExpenseById
);

router.post(
  '/',
  requirePermission(PERMISSIONS.EXPENSES_MANAGE),
  createExpense
);

router.put(
  '/:id',
  requirePermission(PERMISSIONS.EXPENSES_MANAGE),
  updateExpense
);

router.delete(
  '/:id',
  requirePermission(PERMISSIONS.EXPENSES_MANAGE),
  deleteExpense
);

export default router;
