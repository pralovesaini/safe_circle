import { User } from '../models/user.model.js';
import { Locality } from '../models/locality.model.js';
import { generateToken } from '../utils/jwt.js';
import { USER_ROLES } from '../constants/roles.js';

/**
 * Register a new citizen account
 * POST /api/auth/register
 */
export const register = async (req, res, next) => {
  try {
    const { fullName, email, password, locality } = req.body;

    // 1. Check for duplicate email
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email address already exists.'
      });
    }

    // 2. Validate locality existence if provided
    if (locality) {
      const localityExists = await Locality.findById(locality);
      if (!localityExists) {
        return res.status(400).json({
          success: false,
          message: 'Selected locality does not exist.'
        });
      }
    }

    // 3. Create user — strictly enforce CITIZEN role, never trusting input
    const user = await User.create({
      fullName,
      email,
      password, // hashed automatically by Mongoose pre-save hook
      locality: locality || null,
      role: USER_ROLES.CITIZEN,
      isActive: true
    });

    // 4. Generate JWT
    const token = generateToken({
      id: user._id,
      role: user.role
    });

    // Populate locality for response
    await user.populate('locality', 'name areaCode centerLatitude centerLongitude');

    res.status(201).json({
      success: true,
      message: 'Citizen registered successfully.',
      token,
      data: {
        user: user.toJSON(),
        token
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Login user with email and password
 * POST /api/auth/login
 */
export const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    // Find user with password included
    const user = await User.findOne({ email }).select('+password').populate('locality', 'name areaCode centerLatitude centerLongitude');

    // Safe error message to prevent email enumeration
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.'
      });
    }

    // Verify password using bcrypt
    const isPasswordValid = await user.comparePassword(password);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.'
      });
    }

    // Check if account is active
    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        message: 'Your account is deactivated. Please contact support.'
      });
    }

    // Generate JWT
    const token = generateToken({
      id: user._id,
      role: user.role
    });

    res.status(200).json({
      success: true,
      message: 'Login successful.',
      token,
      data: {
        user: user.toJSON(),
        token
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get currently authenticated user profile
 * GET /api/auth/me
 */
export const getMe = async (req, res) => {
  res.status(200).json({
    success: true,
    data: {
      user: req.user
    }
  });
};

/**
 * User logout (Stateless JWT token disposal)
 * POST /api/auth/logout
 */
export const logout = async (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Logout successful. Please remove the authentication token on the client side.'
  });
};

