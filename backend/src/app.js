import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'path';
import { fileURLToPath } from 'url';

import apiRouter from './routes/index.js';
import { connectDatabase } from './config/db.js';
import { requestContext } from './middleware/requestContext.js';
import { requestLogger } from './middleware/requestLogger.js';
import { notFoundHandler } from './middleware/notFoundHandler.js';
import { errorHandler } from './middleware/errorHandler.js';
import { AppError } from './utils/AppError.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Initialize Express application
const app = express();

// Trust proxy only when explicitly configured or running behind Vercel's edge proxy
if (process.env.TRUST_PROXY === '1' || process.env.TRUST_PROXY === 'true' || process.env.VERCEL === '1') {
  app.set('trust proxy', 1);
}

// 0. Security Headers (Helmet)
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' }
  })
);

// 1. Core Parsing Middleware (Faculty Requirement: express.json)
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));

// 2. CORS Configuration (Environment-aware)
const normalizeOrigin = (origin) => origin.trim().replace(/\/+$/, '');
const allowedOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map(normalizeOrigin).filter(Boolean)
  : ['http://localhost:5173', 'http://127.0.0.1:5173'];

app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (like mobile apps, curl, or Postman)
    if (!origin) {
      return callback(null, true);
    }
    const normalized = normalizeOrigin(origin);
    if (allowedOrigins.includes(normalized) || allowedOrigins.includes('*')) {
      return callback(null, true);
    }
    return callback(new AppError('Origin is not permitted by CORS policy.', 403, 'CORS_FORBIDDEN'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'Idempotency-Key'],
  exposedHeaders: ['Content-Disposition']
}));

// 3. Static Assets Middleware (Faculty Requirement: express.static)
app.use('/static', express.static(path.join(__dirname, '../public')));

// 4. Custom Middleware & Chaining (Faculty Requirement: custom middleware & chaining)
app.use(requestContext); // Injects req.id and req.startTime
app.use(requestLogger);  // Uses req.startTime to calculate latency and log request

// 5. Root route
app.get('/', (req, res) => {
  res.redirect('/api');
});

// 6. API Routes (ensure MongoDB connection is established in serverless/warm-start environments)
app.use(
  '/api',
  async (req, res, next) => {
    try {
      await connectDatabase();
    } catch {
      // Graceful fallback handled by route/health checks
    }
    next();
  },
  apiRouter
);

// 7. 404 Handler for undefined routes
app.use(notFoundHandler);

// 8. Centralized Global Error Handler
app.use(errorHandler);

export default app;

