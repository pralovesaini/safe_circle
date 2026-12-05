import { Router } from 'express';
import { authenticateUser } from '../middleware/authenticateUser.js';
import { createHelpRequest, getHelpRequests } from '../controllers/helpRequest.controller.js';

const router = Router();

router.use(authenticateUser);

router.post('/', createHelpRequest);
router.get('/', getHelpRequests);

export default router;

