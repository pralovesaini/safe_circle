import { Router } from 'express';
import { authenticateUser } from '../middleware/authenticateUser.js';
import { authorizeRoles } from '../middleware/authorizeRoles.js';
import { USER_ROLES } from '../constants/roles.js';
import {
  getOverview,
  getUsers,
  getUserDetails,
  verifyUser,
  restrictUserMessaging,
  getReportedMessages,
  deleteChatMessage,
  getSosAlerts,
  getSosConversation,
  getPoliceStations,
  updatePoliceStation,
  createPoliceStation,
  getAuditLogs,
  getAiEvaluation,
  getReports,
  updateReportStatus
} from '../controllers/admin.controller.js';
import {
  authenticateKycStream,
  getAdminKycSubmissions,
  streamKycVideo,
  streamKycDocument,
  reviewKycSubmission
} from '../controllers/kyc.controller.js';

const router = Router();

// Stream KYC video & document photo (supports Bearer token OR ?token= for HTML5 <video>/<img>; enforces POLICE_ADMIN/MODERATOR role)
router.get('/kyc/:id/video', authenticateKycStream, streamKycVideo);
router.get('/kyc/:id/document', authenticateKycStream, streamKycDocument);

// Strictly protect all admin routes: must be authenticated and have MODERATOR or POLICE_ADMIN role
router.use(authenticateUser);
router.use(authorizeRoles(USER_ROLES.MODERATOR, USER_ROLES.POLICE_ADMIN));

// Video KYC Police Review Queue
router.get('/kyc', getAdminKycSubmissions);
router.patch('/kyc/:id/review', reviewKycSubmission);

// 1. Overview & Stats
router.get('/overview', getOverview);

// 2. User Management & Verification (Part 2)
router.get('/users', getUsers);
router.get('/users/:id/details', getUserDetails);
router.patch('/users/:id/verify', verifyUser);
router.patch('/users/:id/restrict', restrictUserMessaging);

// 3. Chat Moderation (Part 3)
router.get('/chat/reported-messages', getReportedMessages);
router.delete('/chat/messages/:id', deleteChatMessage);

// 4. SOS Monitoring & Emergency Conversations (Part 4 & 5)
router.get('/sos', getSosAlerts);
router.get('/sos/:id/conversation', getSosConversation);

// 5. Police Station Directory Management (Part 6)
router.get('/police-stations', getPoliceStations);
router.post('/police-stations', createPoliceStation);
router.patch('/police-stations/:id', updatePoliceStation);

// 6. Audit Logs (Part 8)
router.get('/audit-logs', getAuditLogs);

// 7. AI Performance & Metrics Evaluation (Part 9)
router.get('/ai/evaluation', getAiEvaluation);

// 8. Reports Management & Status
router.get('/reports', getReports);
router.patch('/reports/:id/status', updateReportStatus);

export default router;

