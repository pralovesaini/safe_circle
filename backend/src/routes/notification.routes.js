import { Router } from 'express';
import { authenticateUser } from '../middleware/authenticateUser.js';
import {
  getNotifications,
  markNotificationRead,
  markAllNotificationsRead
} from '../controllers/notification.controller.js';

const router = Router();

router.use(authenticateUser);

router.get('/', getNotifications);
router.patch('/read-all', markAllNotificationsRead);
router.patch('/:id/read', markNotificationRead);

export default router;
