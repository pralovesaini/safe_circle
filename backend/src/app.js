import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import cors from 'cors';
import helmet from 'helmet';
import { ENV } from './config/env.js';
import apiRouter from './routes/index.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFoundHandler } from './middleware/notFoundHandler.js';
import { mongoSanitize } from './middleware/mongoSanitize.js';
import { globalApiLimiter } from './middleware/rateLimiter.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// Trust reverse proxies (Render, Railway, Cloudflare) for accurate client IP & rate limiting
app.set('trust proxy', 1);

// Security HTTP headers (allow Leaflet/OSM tiles, Google Fonts & Cloudinary media on hosted Police Console)
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' }
  })
);

// Cross-Origin Resource Sharing
app.use(
  cors({
    origin: (origin, callback) => {
      // In development, allow all origins (localhost, 127.0.0.1, Expo, etc.)
      if (ENV.NODE_ENV !== 'production') {
        return callback(null, true);
      }
      if (!origin || ENV.CORS_ORIGIN.includes('*') || ENV.CORS_ORIGIN.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error('Blocked by CORS policy'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
  })
);

// Body parsers
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Sanitize MongoDB operators from request body/query/params (NoSQL injection prevention)
app.use(mongoSanitize);

// Rate limiter for general API endpoints in production
if (ENV.NODE_ENV === 'production') {
  app.use('/api', globalApiLimiter);
}

// Root route
app.get('/', (req, res) => {
  res.status(200).json({
    message: 'SafeCircle Backend API is active',
    version: '1.0.0',
    documentation: '/api/health',
    policePortal: '/admin',
    emergencyHelpline: ENV.EMERGENCY_HELPLINE,
    disclaimer: 'SafeCircle is not a replacement for India emergency number 112.'
  });
});

// Mount API router for both /api and /api/v1 conventions
app.use('/api', apiRouter);
app.use('/api/v1', apiRouter);

// Serve built Police & Moderator Web Console at /admin (ready out-of-the-box on Render)
const hostedAdminDir = path.resolve(__dirname, '../public/admin');
if (fs.existsSync(hostedAdminDir)) {
  app.use('/admin', express.static(hostedAdminDir));
  app.get(/^\/admin(?:\/.*)?$/, (req, res) => {
    res.sendFile(path.join(hostedAdminDir, 'index.html'));
  });
}

// 404 handler for unrecognized routes
app.use(notFoundHandler);

// Centralized error handling middleware
app.use(errorHandler);

export default app;
