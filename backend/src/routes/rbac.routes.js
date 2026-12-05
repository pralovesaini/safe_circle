import { Router } from 'express';
import { authenticateUser } from '../middleware/authenticateUser.js';
import { authorizeRoles } from '../middleware/authorizeRoles.js';
import { USER_ROLES } from '../constants/roles.js';

const router = Router();

router.use(authenticateUser);

/**
 * Moderator review endpoint (Accessible by MODERATOR and POLICE_ADMIN)
 */
router.get(
  '/moderator/dashboard',
  authorizeRoles(USER_ROLES.MODERATOR, USER_ROLES.POLICE_ADMIN),
  (req, res) => {
    res.status(200).json({
      success: true,
      message: 'Welcome to the Community Moderator Review Center.',
      user: {
        id: req.user._id,
        role: req.user.role
      }
    });
  }
);

/**
 * Simulated Police Admin console endpoint (Accessible strictly by POLICE_ADMIN)
 */
router.get(
  '/police/dashboard',
  authorizeRoles(USER_ROLES.POLICE_ADMIN),
  (req, res) => {
    res.status(200).json({
      success: true,
      message: 'Welcome to the Simulated Police Command Center.',
      disclaimer: 'Academic simulation only. Not an actual emergency dispatch connection.',
      user: {
        id: req.user._id,
        role: req.user.role
      }
    });
  }
);

export default router;

