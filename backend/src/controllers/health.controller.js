import mongoose from 'mongoose';
import { ENV } from '../config/env.js';

export const getHealth = (req, res) => {
  const dbStatus = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';

  res.status(200).json({
    success: true,
    data: {
      service: 'SafeCircle Backend API',
      status: 'healthy',
      environment: ENV.NODE_ENV,
      database: dbStatus,
      timestamp: new Date().toISOString(),
      emergencyHelpline: ENV.EMERGENCY_HELPLINE,
      disclaimer: 'SafeCircle is a community mutual-aid platform. It does not replace India emergency number 112.'
    }
  });
};

