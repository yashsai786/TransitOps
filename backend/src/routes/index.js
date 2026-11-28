import { Router } from 'express';
import healthRoutes from './healthRoutes.js';
import authRoutes from './authRoutes.js';
import vehicleRoutes from './vehicleRoutes.js';
import driverRoutes from './driverRoutes.js';
import tripRoutes from './tripRoutes.js';
import routingRoutes from './routingRoutes.js';
import maintenanceRoutes from './maintenanceRoutes.js';
import fuelRoutes from './fuelRoutes.js';
import expenseRoutes from './expenseRoutes.js';
import dashboardRoutes from './dashboardRoutes.js';
import reportRoutes from './reportRoutes.js';

const apiRouter = Router();

// Platform health and status monitoring
apiRouter.use('/health', healthRoutes);

// Authentication & Identity
apiRouter.use('/auth', authRoutes);

// Fleet Vehicle Registry
apiRouter.use('/vehicles', vehicleRoutes);

// Driver Management
apiRouter.use('/drivers', driverRoutes);

// Trip Management
apiRouter.use('/trips', tripRoutes);

// Location & Routing Services
apiRouter.use('/routing', routingRoutes);

// Maintenance & Service Logs
apiRouter.use('/maintenance', maintenanceRoutes);

// Fuel Purchase Logs
apiRouter.use('/fuel', fuelRoutes);

// Operational Expenses
apiRouter.use('/expenses', expenseRoutes);

// Operational Dashboard KPIs
apiRouter.use('/dashboard', dashboardRoutes);

// Operational & Financial Reports
apiRouter.use('/reports', reportRoutes);

// Base API route
apiRouter.get('/', (req, res) => {
  res.status(200).json({
    success: true,
    name: 'TransitOps Platform API',
    version: '1.0.0',
    status: 'online',
    endpoints: {
      health: '/api/health',
      auth: {
        register: 'POST /api/auth/register',
        login: 'POST /api/auth/login',
        me: 'GET /api/auth/me',
        permissions: 'GET /api/auth/permissions',
        roles: 'GET /api/auth/roles',
        provisionAdmin: 'POST /api/auth/provision-admin',
        logout: 'POST /api/auth/logout'
      },
      vehicles: {
        list: 'GET /api/vehicles',
        getById: 'GET /api/vehicles/:id',
        create: 'POST /api/vehicles',
        update: 'PUT /api/vehicles/:id',
        retire: 'PATCH /api/vehicles/:id/retire',
        delete: 'DELETE /api/vehicles/:id'
      },
      drivers: {
        list: 'GET /api/drivers',
        getById: 'GET /api/drivers/:id',
        create: 'POST /api/drivers',
        update: 'PUT /api/drivers/:id',
        updateStatus: 'PATCH /api/drivers/:id/status',
        delete: 'DELETE /api/drivers/:id'
      },
      trips: {
        list: 'GET /api/trips',
        eligibleVehicles: 'GET /api/trips/eligible-vehicles',
        eligibleDrivers: 'GET /api/trips/eligible-drivers',
        getById: 'GET /api/trips/:id',
        create: 'POST /api/trips',
        update: 'PUT /api/trips/:id',
        dispatch: 'PATCH /api/trips/:id/dispatch',
        complete: 'PATCH /api/trips/:id/complete',
        cancel: 'PATCH /api/trips/:id/cancel',
        delete: 'DELETE /api/trips/:id'
      },
      routing: {
        geocode: 'GET /api/routing/geocode?q=<location>&limit=<1-10>',
        calculate: 'POST /api/routing/calculate'
      },
      maintenance: {
        list: 'GET /api/maintenance',
        getById: 'GET /api/maintenance/:id',
        create: 'POST /api/maintenance',
        update: 'PUT /api/maintenance/:id',
        start: 'PATCH /api/maintenance/:id/start',
        complete: 'PATCH /api/maintenance/:id/complete',
        cancel: 'PATCH /api/maintenance/:id/cancel',
        delete: 'DELETE /api/maintenance/:id'
      },
      fuel: {
        list: 'GET /api/fuel',
        getById: 'GET /api/fuel/:id',
        create: 'POST /api/fuel',
        update: 'PUT /api/fuel/:id',
        delete: 'DELETE /api/fuel/:id'
      },
      expenses: {
        list: 'GET /api/expenses',
        getById: 'GET /api/expenses/:id',
        create: 'POST /api/expenses',
        update: 'PUT /api/expenses/:id',
        delete: 'DELETE /api/expenses/:id'
      },
      dashboard: {
        overview: 'GET /api/dashboard/overview?vehicleType=&vehicleId=',
        activity: 'GET /api/dashboard/activity?limit=10',
        alerts: 'GET /api/dashboard/alerts?limit=20',
        charts: 'GET /api/dashboard/charts?vehicleType=&vehicleId=&startDate=&endDate=&granularity=auto'
      },
      reports: {
        fuelEfficiency: 'GET /api/reports/fuel-efficiency?vehicleType=&vehicleId=&startDate=&endDate=&page=1&limit=20',
        operatingCosts: 'GET /api/reports/operating-costs?vehicleType=&vehicleId=&startDate=&endDate=&page=1&limit=20',
        vehiclePerformance: 'GET /api/reports/vehicle-performance?vehicleType=&vehicleId=&startDate=&endDate=&page=1&limit=20',
        exportCsv: 'GET /api/reports/export?reportType=fuel-efficiency|operating-costs|vehicle-performance'
      }
    }
  });
});

export default apiRouter;
