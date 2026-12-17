import { User } from '../models/user.model.js';
import { Locality } from '../models/locality.model.js';

/**
 * Get current user profile
 * GET /api/users/profile
 */
export const getProfile = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).populate('locality', 'name areaCode centerLatitude centerLongitude');
    res.status(200).json({
      success: true,
      data: {
        user
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Update current user profile (fullName, locality only)
 * PATCH /api/users/profile
 */
export const updateProfile = async (req, res, next) => {
  try {
    const { fullName, locality } = req.body;
    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found.'
      });
    }

    if (fullName) {
      user.fullName = fullName.trim();
    }

    if (locality !== undefined) {
      if (locality) {
        const localityExists = await Locality.findById(locality);
        if (!localityExists) {
          return res.status(400).json({
            success: false,
            message: 'Selected locality does not exist.'
          });
        }
        user.locality = locality;
      } else {
        user.locality = null;
      }
    }

    await user.save();
    await user.populate('locality', 'name areaCode centerLatitude centerLongitude');

    res.status(200).json({
      success: true,
      message: 'Profile updated successfully.',
      data: {
        user: user.toJSON()
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Change current user password
 * PATCH /api/users/change-password
 */
export const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;

    const user = await User.findById(req.user._id).select('+password');

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found.'
      });
    }

    // Verify current password
    const isMatch = await user.comparePassword(currentPassword);
    if (!isMatch) {
      return res.status(400).json({
        success: false,
        message: 'Current password provided is incorrect.'
      });
    }

    // Set new password (will be hashed by pre-save hook)
    user.password = newPassword;
    await user.save();

    res.status(200).json({
      success: true,
      message: 'Password changed successfully.'
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Block a user in locality chat
 * POST /api/users/block/:userId
 */
export const blockUser = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const user = await User.findById(req.user._id);

    if (userId === req.user._id.toString()) {
      return res.status(400).json({
        success: false,
        message: 'You cannot block yourself.'
      });
    }

    if (!user.blockedUsers.includes(userId)) {
      user.blockedUsers.push(userId);
      await user.save();
    }

    res.status(200).json({
      success: true,
      message: 'User blocked successfully in locality chat.'
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Unblock a user
 * DELETE /api/users/block/:userId
 */
export const unblockUser = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const user = await User.findById(req.user._id);

    user.blockedUsers = user.blockedUsers.filter((id) => id.toString() !== userId);
    await user.save();

    res.status(200).json({
      success: true,
      message: 'User unblocked successfully.'
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Update verification status (Staff or Self-Verification in Dev/Simulated mode)
 * PATCH /api/users/:userId/verification
 */
export const updateVerificationStatus = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const { status } = req.body;

    if (!['UNVERIFIED', 'PENDING', 'VERIFIED'].includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid verification status.'
      });
    }

    const isStaff = ['MODERATOR', 'POLICE_ADMIN'].includes(req.user?.role);
    if (!isStaff && status === 'VERIFIED') {
      return res.status(403).json({
        success: false,
        message: 'Self-verification is disabled. Please submit Video KYC for Police approval.'
      });
    }

    const targetUser = await User.findById(userId);
    if (!targetUser) {
      return res.status(404).json({
        success: false,
        message: 'User not found.'
      });
    }

    targetUser.verificationStatus = status;
    await targetUser.save();

    res.status(200).json({
      success: true,
      message: `User verification status updated to ${status}.`,
      data: {
        userId: targetUser._id,
        verificationStatus: targetUser.verificationStatus
      }
    });
  } catch (error) {
    next(error);
  }
};

