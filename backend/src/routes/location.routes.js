import { Router } from 'express';
import { authenticateUser } from '../middleware/authenticateUser.js';
import {
  shareLocation,
  revokeLocation,
  getSharingStatus
} from '../controllers/location.controller.js';

const router = Router();

router.use(authenticateUser);

router.post('/share', shareLocation);
router.patch('/revoke', revokeLocation);
router.get('/sharing-status', getSharingStatus);

export default router;

