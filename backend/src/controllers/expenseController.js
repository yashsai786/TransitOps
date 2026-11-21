import * as expenseService from '../services/expenseService.js';
import {
  validateExpenseId,
  validateCreateExpensePayload,
  validateUpdateExpensePayload,
  validateExpenseQueryParams
} from '../validators/expenseValidator.js';

/**
 * GET /api/expenses
 * Retrieve operational expenses with search, filtering, sorting, and pagination.
 */
export const getExpenses = async (req, res, next) => {
  try {
    const queryOptions = validateExpenseQueryParams(req.query);
    const { expenses, pagination } = await expenseService.getAllExpenses(queryOptions);

    res.status(200).json({
      success: true,
      count: expenses.length,
      data: {
        expenses,
        pagination
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/expenses/:id
 * Retrieve a single expense record by ID.
 */
export const getExpenseById = async (req, res, next) => {
  try {
    const expenseId = validateExpenseId(req.params.id);
    const expense = await expenseService.getExpenseById(expenseId);

    res.status(200).json({
      success: true,
      data: {
        expense
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/expenses
 * Create a manually recorded operational expense (Toll, Insurance, Permit, Parking, Fine, Other).
 */
export const createExpense = async (req, res, next) => {
  try {
    const validatedData = validateCreateExpensePayload(req.body);
    const expense = await expenseService.createExpense(validatedData);

    res.status(201).json({
      success: true,
      message: 'Operational expense recorded successfully.',
      data: {
        expense
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/expenses/:id
 * Update an eligible manually recorded operational expense.
 */
export const updateExpense = async (req, res, next) => {
  try {
    const expenseId = validateExpenseId(req.params.id);
    const updates = validateUpdateExpensePayload(req.body);
    const expense = await expenseService.updateExpense(expenseId, updates);

    res.status(200).json({
      success: true,
      message: 'Operational expense updated successfully.',
      data: {
        expense
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/expenses/:id
 * Delete an eligible manually recorded operational expense.
 */
export const deleteExpense = async (req, res, next) => {
  try {
    const expenseId = validateExpenseId(req.params.id);
    const deletedExpense = await expenseService.deleteExpense(expenseId);

    res.status(200).json({
      success: true,
      message: 'Operational expense deleted successfully.',
      data: {
        expense: deletedExpense
      }
    });
  } catch (error) {
    next(error);
  }
};
