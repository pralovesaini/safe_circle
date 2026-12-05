import { Router } from 'express';
import { authenticateUser } from '../middleware/authenticateUser.js';
import { createReport, getReports, getReportById, verifyReport } from '../controllers/report.controller.js';

const router = Router();

router.use(authenticateUser);

router.post('/', createReport);
router.get('/', getReports);
router.get('/:id', getReportById);
router.post('/:id/verify', verifyReport);

export default router;
