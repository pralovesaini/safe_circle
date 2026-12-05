import { Router } from 'express';
import { authenticateUser } from '../middleware/authenticateUser.js';
import { getNotices, createNotice } from '../controllers/notice.controller.js';

const router = Router();

router.use(authenticateUser);

router.get('/', getNotices);
router.post('/', createNotice);

export default router;
