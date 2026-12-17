import { Router } from 'express';
import {
  getProfile,
  updateProfile,
  changePassword,
  blockUser,
  unblockUser,
  updateVerificationStatus
} from '../controllers/user.controller.js';
import {
  getKycChallenge,
  getMyKycStatus,
  submitVideoKyc,
  kycMediaUpload
} from '../controllers/kyc.controller.js';
import { updateProfileValidator, changePasswordValidator } from '../validators/user.validator.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { authenticateUser } from '../middleware/authenticateUser.js';

const router = Router();

// All user routes require active authentication
router.use(authenticateUser);

router.get('/profile', getProfile);
router.patch('/profile', updateProfileValidator, validateRequest, updateProfile);
router.patch('/change-password', changePasswordValidator, validateRequest, changePassword);

// Block & Unblock members in locality chat
router.post('/block/:userId', blockUser);
router.delete('/block/:userId', unblockUser);

// Verification status updater
router.patch('/:userId/verification', updateVerificationStatus);

// Video KYC routes (Citizen submission & status)
router.get('/kyc/challenge', getKycChallenge);
router.get('/kyc/status', getMyKycStatus);
router.post(
  '/kyc',
  kycMediaUpload.fields([
    { name: 'video', maxCount: 1 },
    { name: 'documentPhoto', maxCount: 1 }
  ]),
  submitVideoKyc
);

export default router;

