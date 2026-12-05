import mongoose from 'mongoose';
import { ENV } from './env.js';

let isConnected = false;
let memoryServer = null;

export const connectDB = async (customUri = null) => {
  const uri = customUri || ENV.MONGODB_URI;

  if (isConnected && mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  const options = {
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000,
    connectTimeoutMS: 10000,
    maxPoolSize: 10,
    autoIndex: true
  };

  try {
    const conn = await mongoose.connect(uri, options);
    isConnected = true;
    console.log(`[Database] MongoDB connected successfully: ${conn.connection.host}/${conn.connection.name}`);
    return conn.connection;
  } catch (error) {
    // If local MongoDB is not running and we are in development, fallback to in-memory MongoDB
    if (
      (error.message.includes('ECONNREFUSED') || error.message.includes('serverSelectionTimeout')) &&
      ENV.NODE_ENV === 'development' &&
      !customUri
    ) {
      console.warn(`[Database Warning] Local MongoDB at ${uri} is not reachable.`);
      console.log('[Database] Starting in-memory MongoDB instance for local development...');
      try {
        const { MongoMemoryServer } = await import('mongodb-memory-server');
        memoryServer = await MongoMemoryServer.create();
        const memoryUri = memoryServer.getUri();
        const conn = await mongoose.connect(memoryUri);
        isConnected = true;
        console.log(`[Database] In-memory MongoDB connected successfully: ${memoryUri}`);
        return conn.connection;
      } catch (memError) {
        console.error('[Database Error] Failed to launch in-memory MongoDB:', memError.message);
      }
    }

    console.error(`[Database Error] Failed to connect to MongoDB: ${error.message}`);
    throw error;
  }
};

export const disconnectDB = async () => {
  if (!isConnected && mongoose.connection.readyState === 0) {
    return;
  }

  try {
    await mongoose.connection.close();
    if (memoryServer) {
      await memoryServer.stop();
      memoryServer = null;
    }
    isConnected = false;
    console.log('[Database] MongoDB connection closed.');
  } catch (error) {
    console.error(`[Database Error] Error closing MongoDB connection: ${error.message}`);
    throw error;
  }
};

// Event listeners for connection monitoring
mongoose.connection.on('connected', () => {
  isConnected = true;
  console.log('[Database] MongoDB connection established.');
});

mongoose.connection.on('disconnected', () => {
  isConnected = false;
  console.warn('[Database] MongoDB connection lost (driver auto-reconnecting)...');
});

mongoose.connection.on('reconnected', () => {
  isConnected = true;
  console.log('[Database] MongoDB connection re-established.');
});

mongoose.connection.on('error', (err) => {
  console.error(`[Database] MongoDB runtime error: ${err.message}`);
});

