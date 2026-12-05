import http from 'http';
import app from './app.js';
import { ENV } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { logger } from './utils/logger.js';
import { initSocketServer } from './services/socket.service.js';

let server = null;

const startServer = async () => {
  try {
    // Connect to database
    await connectDB();

    // Create HTTP and Socket.IO server
    const httpServer = http.createServer(app);
    initSocketServer(httpServer);

    server = httpServer.listen(ENV.PORT, () => {
      logger.info(`SafeCircle API server running in [${ENV.NODE_ENV}] mode on port ${ENV.PORT}`);
      logger.info(`Health check available at http://localhost:${ENV.PORT}/api/v1/health`);
      logger.info(`Socket.IO real-time locality group chat service initialized`);
    });
  } catch (error) {
    logger.error('Failed to start server due to database or initialization error:', error.message);
    process.exit(1);
  }
};

// Graceful shutdown handling
const gracefulShutdown = async (signal) => {
  logger.warn(`Received ${signal}. Starting graceful shutdown...`);

  if (server) {
    server.close(async () => {
      logger.info('HTTP server closed.');
      try {
        await disconnectDB();
        logger.info('Graceful shutdown completed successfully.');
        process.exit(0);
      } catch (err) {
        logger.error('Error during database disconnection during shutdown:', err.message);
        process.exit(1);
      }
    });

    // Force close if graceful shutdown hangs
    setTimeout(() => {
      logger.error('Forced shutdown due to timeout (10s).');
      process.exit(1);
    }, 10000).unref();
  } else {
    process.exit(0);
  }
};

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled Promise Rejection:', reason);
});

process.on('uncaughtException', (err) => {
  logger.error('Uncaught Exception thrown:', err);
  gracefulShutdown('uncaughtException');
});

startServer();

