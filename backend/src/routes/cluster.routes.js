import { Router } from 'express';
import { authenticateUser } from '../middleware/authenticateUser.js';
import { authorizeRoles } from '../middleware/authorizeRoles.js';
import { USER_ROLES } from '../constants/roles.js';
import {
  getClusters,
  getClusterStats,
  getClusterById,
  getClusterReports,
  reviewClusterReport,
  updateClusterStatus
} from '../controllers/cluster.controller.js';

const router = Router();

// Require valid authentication for all cluster operations
router.use(authenticateUser);

// Cluster overview and analytics (declared before /:id)
router.get('/', getClusters);
router.get('/stats', getClusterStats);

// Single cluster retrieval
router.get('/:id', getClusterById);
router.get('/:id/reports', getClusterReports);

// Moderator-protected actions (Part 4)
router.post(
  '/:id/review',
  authorizeRoles(USER_ROLES.MODERATOR, USER_ROLES.POLICE_ADMIN),
  reviewClusterReport
);

router.patch(
  '/:id/status',
  authorizeRoles(USER_ROLES.MODERATOR, USER_ROLES.POLICE_ADMIN),
  updateClusterStatus
);

export default router;

