import { verifyToken } from '../utils/jwt.js';
import { User } from '../models/user.model.js';

/**
 * Middleware to authenticate requests via JWT Bearer token.
 * Populates req.user with the active authenticated user (without password).
 */
export const authenticateUser = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        message: 'Authentication token is required. Please provide a valid Bearer token.'
      });
    }

    const token = authHeader.split(' ')[1];

    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Authentication token is malformed.'
      });
    }

    let decoded;
    try {
      decoded = verifyToken(token);
    } catch (jwtError) {
      if (jwtError.name === 'TokenExpiredError') {
        return res.status(401).json({
          success: false,
          message: 'Authentication token has expired. Please log in again.'
        });
      }
      return res.status(401).json({
        success: false,
        message: 'Invalid authentication token.'
      });
    }

    // Retrieve active user from database
    const user = await User.findById(decoded.id).select('-password').populate('locality', 'name areaCode centerLatitude centerLongitude');

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'User account not found or session has been revoked.'
      });
    }

    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        message: 'Your account has been deactivated. Contact an administrator.'
      });
    }

    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
};

