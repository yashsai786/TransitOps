import { Router } from 'express';
import healthRoutes from './healthRoutes.js';
import authRoutes from './authRoutes.js';
import vehicleRoutes from './vehicleRoutes.js';

const apiRouter = Router();

// Platform health and status monitoring
apiRouter.use('/health', healthRoutes);

// Authentication & Identity
apiRouter.use('/auth', authRoutes);

// Fleet Vehicle Registry
apiRouter.use('/vehicles', vehicleRoutes);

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
      }
    }
  });
});

export default apiRouter;
