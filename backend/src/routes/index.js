import { Router } from 'express';
import authRoutes from './auth.routes.js';
import userRoutes from './user.routes.js';
import localityRoutes from './locality.routes.js';
import reportRoutes from './report.routes.js';
import clusterRoutes from './cluster.routes.js';
import noticeRoutes from './notice.routes.js';
import chatRoutes from './chat.routes.js';
import sosRoutes from './sos.routes.js';
import locationRoutes from './location.routes.js';
import mapRoutes from './map.routes.js';
import rbacRoutes from './rbac.routes.js';
import adminRoutes from './admin.routes.js';
import helpRequestRoutes from './helpRequest.routes.js';
import healthRoutes from './health.routes.js';
import notificationRoutes from './notification.routes.js';

const router = Router();

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/localities', localityRoutes);
router.use('/reports', reportRoutes);
router.use('/clusters', clusterRoutes);
router.use('/notices', noticeRoutes);
router.use('/chat', chatRoutes);
router.use('/sos', sosRoutes);
router.use('/location', locationRoutes);
router.use('/map', mapRoutes);
router.use('/help-requests', helpRequestRoutes);
router.use('/rbac', rbacRoutes);
router.use('/admin', adminRoutes);
router.use('/health', healthRoutes);
router.use('/notifications', notificationRoutes);

export default router;
