import { Router } from 'express';
import { authenticateUser } from '../middleware/authenticateUser.js';
import {
  getUserChatGroup,
  getGroupMessages,
  postGroupMessage,
  reportMessage,
  deleteMessage,
  getDirectConversations,
  getDirectMessages,
  sendDirectMessage,
  editDirectMessage,
  markDirectMessagesRead,
  getChatRequests,
  sendChatRequest,
  acceptChatRequest,
  rejectChatRequest,
  unfriendUser,
  getLocalityGroupMembers
} from '../controllers/chat.controller.js';

const router = Router();

// All chat routes require valid JWT authentication
router.use(authenticateUser);

// Locality Group Chat
router.get('/groups', getUserChatGroup);
router.get('/groups/:groupId/messages', getGroupMessages);
router.post('/groups/:groupId/messages', postGroupMessage);
router.get('/locality/:localityId/members', getLocalityGroupMembers);

// Message Moderation
router.post('/messages/:messageId/report', reportMessage);
router.patch('/messages/:messageId/edit', editDirectMessage);
router.delete('/messages/:messageId', deleteMessage);

// Instagram-style Chat Requests (Accept / Reject before direct chat)
router.get('/requests', getChatRequests);
router.post('/requests/:recipientId', sendChatRequest);
router.patch('/requests/:peerId/accept', acceptChatRequest);
router.patch('/requests/:peerId/reject', rejectChatRequest);
router.delete('/friends/:peerId', unfriendUser);

// 1-to-1 Direct Messaging
router.get('/conversations', getDirectConversations);
router.get('/direct/:recipientId', getDirectMessages);
router.post('/direct/:recipientId', sendDirectMessage);
router.patch('/direct/:recipientId/read', markDirectMessagesRead);

export default router;
