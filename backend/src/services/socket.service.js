import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { ENV } from '../config/env.js';
import { User, ChatMessage, Locality } from '../models/index.js';
import { validateOutgoingMessage } from './antiSpam.service.js';
import { chatSpamService } from '../ai/services/chatSpam.service.js';
import { USER_ROLES } from '../constants/roles.js';

let io = null;

// Track active socket counts per locality: localityId -> Set of socketIds
const localityActiveSockets = new Map();
// Track currently online authenticated userIds: userId -> Set of socketIds
const onlineUserSockets = new Map();
// Track active 1-to-1 chat views: socketId -> { userId, peerId }
const activeDirectChats = new Map();

export const getOnlineUserIds = () => new Set(onlineUserSockets.keys());

export const isUserActivelyInChatWith = (userId, peerId) => {
  if (!userId || !peerId) return false;
  const uid = String(userId);
  const pid = String(peerId);
  for (const entry of activeDirectChats.values()) {
    if (entry.userId === uid && entry.peerId === pid) {
      return true;
    }
  }
  return false;
};

export const initSocketServer = (httpServer) => {
  io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => callback(null, true),
      credentials: true,
      methods: ['GET', 'POST']
    },
    pingTimeout: 30000,
    pingInterval: 10000
  });

  // Socket.IO Handshake Authentication Middleware
  io.use(async (socket, next) => {
    try {
      const authHeader = socket.handshake.auth?.token || socket.handshake.headers?.authorization;
      if (!authHeader) {
        return next(new Error('Authentication token required'));
      }

      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : authHeader;
      const decoded = jwt.verify(token, ENV.JWT_SECRET);
      const userId = decoded.id || decoded.userId;

      const user = await User.findById(userId).populate('locality');
      if (!user || !user.isActive) {
        return next(new Error('User account not found or deactivated'));
      }

      // Attach user to socket
      socket.user = user;
      next();
    } catch (err) {
      return next(new Error('Invalid or expired authentication token'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.user;
    let joinedRoom = null;

    // Automatically join personal notification & direct chat room
    const userIdStr = String(user._id);
    if (!onlineUserSockets.has(userIdStr)) {
      onlineUserSockets.set(userIdStr, new Set());
    }
    onlineUserSockets.get(userIdStr).add(socket.id);
    socket.join(`user:${user._id}`);

    // Automatically join assigned locality channel for live SOS alerts
    const initialLocId = user.locality?._id ? user.locality._id.toString() : user.locality?.toString();
    if (initialLocId) {
      socket.join(`locality:${initialLocId}`);
    }

    // Automatically join staff SOS monitoring room for Moderator and Police Admin
    if ([USER_ROLES.MODERATOR, USER_ROLES.POLICE_ADMIN].includes(user.role)) {
      socket.join('staff_sos_monitor');
    }

    // 1. Join Locality Group
    socket.on('join_locality_group', async ({ localityId }, callback = () => {}) => {
      try {
        if (!localityId) {
          return callback({ success: false, error: 'Locality ID is required' });
        }

        // Strict Security 1: Verification status check
        if (user.verificationStatus !== 'VERIFIED') {
          return callback({
            success: false,
            error: 'Access restricted: Only citizens with verified status can participate in the locality group chat.'
          });
        }

        // Strict Security 2: Locality authorization check
        const userLocalityId = user.locality?._id ? user.locality._id.toString() : user.locality?.toString();
        if (user.role === USER_ROLES.CITIZEN && userLocalityId !== localityId.toString()) {
          return callback({
            success: false,
            error: 'Unauthorized: You may only access your own assigned locality group chat.'
          });
        }

        const roomName = `locality:${localityId}`;
        socket.join(roomName);
        joinedRoom = roomName;

        // Track active members
        if (!localityActiveSockets.has(localityId)) {
          localityActiveSockets.set(localityId, new Set());
        }
        localityActiveSockets.get(localityId).add(socket.id);

        const activeCount = localityActiveSockets.get(localityId).size;
        io.to(roomName).emit('locality_presence', {
          localityId,
          activeMemberCount: activeCount
        });

        callback({
          success: true,
          localityId,
          activeMemberCount: activeCount
        });
      } catch (err) {
        callback({ success: false, error: err.message });
      }
    });

    // 2. Leave Locality Group
    socket.on('leave_locality_group', ({ localityId }) => {
      if (!localityId) return;
      const roomName = `locality:${localityId}`;
      socket.leave(roomName);

      if (localityActiveSockets.has(localityId)) {
        localityActiveSockets.get(localityId).delete(socket.id);
        const count = localityActiveSockets.get(localityId).size;
        io.to(roomName).emit('locality_presence', {
          localityId,
          activeMemberCount: count
        });
      }
    });

    // 3. Send Message
    socket.on('send_message', async ({ localityId, text, isAnnouncement }, callback = () => {}) => {
      try {
        // Verification enforcement
        if (user.verificationStatus !== 'VERIFIED') {
          return callback({
            success: false,
            error: 'Only VERIFIED citizens can send messages in the locality group chat.'
          });
        }

        // Locality authorization enforcement
        const userLocalityId = user.locality?._id ? user.locality._id.toString() : user.locality?.toString();
        if (user.role === USER_ROLES.CITIZEN && userLocalityId !== localityId.toString()) {
          return callback({
            success: false,
            error: 'You are not authorized to post in this locality.'
          });
        }

        // Dedicated AI Chat Spam & Moderation Evaluation
        const spamEvaluation = await chatSpamService.evaluate(user, text);

        const isMod = [USER_ROLES.MODERATOR, USER_ROLES.POLICE_ADMIN].includes(user.role);
        const messageType = isAnnouncement && isMod ? 'ANNOUNCEMENT' : 'STANDARD';

        const message = await ChatMessage.create({
          locality: localityId,
          sender: user._id,
          text: spamEvaluation.sanitizedText,
          messageType,
          isPinned: messageType === 'ANNOUNCEMENT',
          aiSpamScore: spamEvaluation.spamScore,
          aiModeration: {
            isSpam: spamEvaluation.isSpam,
            spamScore: spamEvaluation.spamScore,
            reason: spamEvaluation.reason,
            needsModeratorReview: spamEvaluation.needsModeratorReview,
            evaluatedAt: new Date()
          }
        });

        const populatedMessage = {
          ...message.toObject(),
          sender: {
            _id: user._id,
            fullName: user.fullName,
            role: user.role,
            verificationStatus: user.verificationStatus
          }
        };

        const roomName = `locality:${localityId}`;
        io.to(roomName).emit('receive_message', populatedMessage);

        callback({ success: true, message: populatedMessage });
      } catch (err) {
        callback({ success: false, error: err.message });
      }
    });

    // 4. User Typing Indicator
    socket.on('user_typing', ({ localityId, isTyping }) => {
      if (!localityId) return;
      const roomName = `locality:${localityId}`;
      socket.to(roomName).emit('user_typing', {
        userId: user._id,
        userName: user.fullName,
        isTyping: !!isTyping
      });
    });

    // 5. Message Reported
    socket.on('message_reported', async ({ messageId, reason }, callback = () => {}) => {
      try {
        const message = await ChatMessage.findById(messageId);
        if (!message) {
          return callback({ success: false, error: 'Message not found' });
        }

        message.reports.push({
          reportedBy: user._id,
          reason: reason || 'Inappropriate or spam message'
        });
        await message.save();

        // Broadcast alert to room so client can show reported badge if needed
        const roomName = `locality:${message.locality}`;
        io.to(roomName).emit('message_reported', {
          messageId,
          reportCount: message.reports.length
        });

        callback({ success: true, messageId });
      } catch (err) {
        callback({ success: false, error: err.message });
      }
    });

    // 6. Message Deleted (by author or Moderator)
    socket.on('message_deleted', async ({ messageId, reason }, callback = () => {}) => {
      try {
        const message = await ChatMessage.findById(messageId);
        if (!message) {
          return callback({ success: false, error: 'Message not found' });
        }

        const isAuthor = message.sender.toString() === user._id.toString();
        const isMod = [USER_ROLES.MODERATOR, USER_ROLES.POLICE_ADMIN].includes(user.role);

        if (!isAuthor && !isMod) {
          return callback({ success: false, error: 'Unauthorized to delete this message' });
        }

        message.isDeleted = true;
        message.deletedBy = user._id;
        message.deletedReason = reason || (isAuthor ? 'Deleted by author' : 'Removed by moderator');
        await message.save();

        const roomName = `locality:${message.locality}`;
        io.to(roomName).emit('message_deleted', {
          messageId,
          deletedReason: message.deletedReason
        });

        callback({ success: true, messageId });
      } catch (err) {
        callback({ success: false, error: err.message });
      }
    });

    // 7. Group Announcement (Moderator / Police Admin only)
    socket.on('group_announcement', async ({ localityId, text }, callback = () => {}) => {
      try {
        const isMod = [USER_ROLES.MODERATOR, USER_ROLES.POLICE_ADMIN].includes(user.role);
        if (!isMod) {
          return callback({ success: false, error: 'Only moderators or police admins can post announcements' });
        }

        const trimmed = (text || '').trim();
        if (!trimmed) {
          return callback({ success: false, error: 'Announcement content is required' });
        }

        const announcement = await ChatMessage.create({
          locality: localityId,
          sender: user._id,
          text: trimmed,
          messageType: 'ANNOUNCEMENT',
          isPinned: true
        });

        const populated = await ChatMessage.findById(announcement._id).populate(
          'sender',
          'fullName role verificationStatus'
        );

        const roomName = `locality:${localityId}`;
        io.to(roomName).emit('group_announcement', populated);
        io.to(roomName).emit('receive_message', populated);

        callback({ success: true, announcement: populated });
      } catch (err) {
        callback({ success: false, error: err.message });
      }
    });

    // 8. Dedicated SOS Room Joining (Strict authorization)
    socket.on('join_sos_room', async ({ sosId }, callback = () => {}) => {
      try {
        if (!sosId) {
          return callback({ success: false, error: 'SOS ID is required' });
        }

        const alert = await (await import('../models/index.js')).SosAlert.findById(sosId);
        if (!alert) {
          return callback({ success: false, error: 'SOS alert not found' });
        }

        const isSender = alert.sender.toString() === user._id.toString();
        const isResponder = alert.responders.some(
          (r) => r.user.toString() === user._id.toString()
        );
        const isStaff = [USER_ROLES.MODERATOR, USER_ROLES.POLICE_ADMIN].includes(user.role);

        if (!isSender && !isResponder && !isStaff) {
          return callback({
            success: false,
            error: 'Unauthorized: You must be an authorized responder or sender to join this private SOS emergency room.'
          });
        }

        socket.join(`sos:${sosId}`);
        callback({ success: true, sosId });
      } catch (err) {
        callback({ success: false, error: err.message });
      }
    });

    // 9. Send Message in Dedicated SOS Conversation
    socket.on('send_sos_message', async ({ sosId, text }, callback = () => {}) => {
      try {
        if (!sosId || !text || !text.trim()) {
          return callback({ success: false, error: 'SOS ID and text are required' });
        }

        const { sosService } = await import('./sos.service.js');
        const message = await sosService.postMessage(user, sosId, text);

        callback({ success: true, message });
      } catch (err) {
        callback({ success: false, error: err.message });
      }
    });

    // 10. Nearby Location Live Update (Approximate only)
    socket.on('nearby_location_updated', async ({ latitude, longitude }, callback = () => {}) => {
      try {
        if (latitude === undefined || longitude === undefined) {
          return callback({ success: false, error: 'Latitude and longitude required' });
        }

        const { locationSharingService } = await import('./locationSharing.service.js');
        const result = await locationSharingService.shareLocation(user, { latitude, longitude });

        if (user.locality) {
          socket.to(`locality:${user.locality}`).emit('nearby_location_updated', {
            userId: user._id,
            approximateLatitude: result.approximateLatitude,
            approximateLongitude: result.approximateLongitude,
            isVerifiedResponder: user.verificationStatus === 'VERIFIED'
          });
        }

        callback({ success: true, result });
      } catch (err) {
        callback({ success: false, error: err.message });
      }
    });

    // 11. 1-to-1 Direct Messaging (Instant Socket Route)
    socket.on('send_direct_message', async ({ recipientId, text, attachments = [] }, callback = () => {}) => {
      try {
        if (!recipientId || !text || !text.trim()) {
          return callback({ success: false, error: 'Recipient ID and message text are required.' });
        }

        if (user._id.toString() === recipientId.toString()) {
          return callback({ success: false, error: 'Cannot send direct messages to yourself.' });
        }

        const { DirectMessage, ChatRequest, User: UserModel } = await import('../models/index.js');
        const [id1, id2] = [user._id.toString(), recipientId.toString()].sort();
        const convId = `${id1}_${id2}`;

        const [recipient, chatReq] = await Promise.all([
          UserModel.findById(recipientId)
            .select('fullName role verificationStatus isActive blockedUsers')
            .lean(),
          ChatRequest.findOne({ conversationId: convId }).lean()
        ]);

        if (!recipient || !recipient.isActive) {
          return callback({ success: false, error: 'Recipient user account not found.' });
        }

        if (recipient.blockedUsers && recipient.blockedUsers.some((b) => String(b) === String(user._id))) {
          return callback({ success: false, error: 'Unable to deliver: user has blocked communication.' });
        }
        if (user.blockedUsers && user.blockedUsers.some((b) => String(b) === String(recipientId))) {
          return callback({ success: false, error: 'You have blocked this user. Unblock them first.' });
        }

        const hasLegacyMsgs = !chatReq ? await DirectMessage.exists({ conversationId: convId }) : false;
        if (chatReq?.status !== 'ACCEPTED' && !hasLegacyMsgs) {
          return callback({
            success: false,
            error: 'Chat request must be accepted before sending messages.'
          });
        }

        const newMsg = await DirectMessage.create({
          conversationId: convId,
          sender: user._id,
          recipient: recipientId,
          text: text.trim(),
          attachments,
          status: 'SENT'
        });

        const populated = {
          ...newMsg.toObject(),
          sender: {
            _id: user._id,
            fullName: user.fullName,
            role: user.role,
            verificationStatus: user.verificationStatus
          },
          recipient: {
            _id: recipient._id,
            fullName: recipient.fullName,
            role: recipient.role,
            verificationStatus: recipient.verificationStatus
          }
        };

        // Deliver in real-time to both recipient and sender
        io.to(`user:${recipientId}`).emit('receive_direct_message', populated);
        io.to(`user:${user._id}`).emit('direct_message_sent', populated);

        // Suppress notifications when the recipient is actively inside this 1-to-1 chat
        const recipientViewingThisChat = isUserActivelyInChatWith(recipientId, user._id);
        if (!recipientViewingThisChat) {
          try {
            const { notificationService } = await import('./notification.service.js');
            notificationService.createAndEmit({
              recipient: recipientId,
              actor: user._id,
              type: 'MESSAGE',
              priority: 'NORMAL',
              title: `New message from ${user.fullName || 'Neighbor'}`,
              body: text.trim().slice(0, 140),
              data: {
                senderId: String(user._id),
                senderName: user.fullName,
                senderRole: user.role,
                senderVerification: user.verificationStatus
              }
            });
          } catch (e) {}
        }

        callback({ success: true, message: populated });
      } catch (err) {
        callback({ success: false, error: err.message });
      }
    });

    // 12. Direct Chat Typing Indicator
    socket.on('direct_typing', ({ recipientId, isTyping }) => {
      if (!recipientId) return;
      io.to(`user:${recipientId}`).emit('direct_typing', {
        senderId: user._id,
        senderName: user.fullName,
        isTyping: !!isTyping
      });
    });

    // 13. Direct Chat Mark Read
    socket.on('mark_direct_read', async ({ senderId }, callback = () => {}) => {
      try {
        if (!senderId) return callback({ success: false, error: 'Sender ID is required.' });

        const { DirectMessage } = await import('../models/index.js');
        const [id1, id2] = [user._id.toString(), senderId.toString()].sort();
        const convId = `${id1}_${id2}`;

        await DirectMessage.updateMany(
          {
            conversationId: convId,
            recipient: user._id,
            status: { $ne: 'READ' }
          },
          {
            status: 'READ',
            readAt: new Date()
          }
        );

        const readPayload = {
          conversationId: convId,
          readBy: user._id,
          peerId: senderId,
          readAt: new Date()
        };
        io.to(`user:${senderId}`).emit('direct_messages_read', readPayload);
        io.to(`user:${user._id}`).emit('direct_messages_read', readPayload);

        callback({ success: true });
      } catch (err) {
        callback({ success: false, error: err.message });
      }
    });

    // 14. Track active 1-to-1 chat room focus to suppress redundant notifications
    socket.on('set_active_direct_chat', ({ peerId }) => {
      if (peerId) {
        activeDirectChats.set(socket.id, { userId: String(user._id), peerId: String(peerId) });
      } else {
        activeDirectChats.delete(socket.id);
      }
    });

    // 15. Direct Message Edit (24-hour window + previous edit history)
    socket.on('edit_direct_message', async ({ messageId, text }, callback = () => {}) => {
      try {
        const trimmed = (text || '').trim();
        if (!messageId || !trimmed) {
          return callback({ success: false, error: 'Message ID and updated text are required.' });
        }
        if (trimmed.length > 1000) {
          return callback({ success: false, error: 'Message cannot exceed 1000 characters.' });
        }
        const { DirectMessage } = await import('../models/index.js');
        const msg = await DirectMessage.findById(messageId);
        if (!msg) {
          return callback({ success: false, error: 'Message not found.' });
        }
        if (String(msg.sender) !== String(user._id)) {
          return callback({ success: false, error: 'Only the sender can edit this message.' });
        }
        const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
        if (Date.now() - new Date(msg.createdAt).getTime() > TWENTY_FOUR_HOURS_MS) {
          return callback({ success: false, error: 'Messages can only be edited within 24 hours of sending.' });
        }
        if (msg.text === trimmed) {
          const existingPop = await DirectMessage.findById(msg._id)
            .populate('sender', 'fullName role verificationStatus')
            .populate('recipient', 'fullName role verificationStatus');
          return callback({ success: true, message: existingPop });
        }

        msg.editHistory.push({ text: msg.text, editedAt: new Date() });
        msg.text = trimmed;
        msg.isEdited = true;
        msg.editedAt = new Date();
        await msg.save();

        const populated = await DirectMessage.findById(msg._id)
          .populate('sender', 'fullName role verificationStatus')
          .populate('recipient', 'fullName role verificationStatus');

        io.to(`user:${msg.recipient}`).emit('direct_message_edited', populated);
        io.to(`user:${msg.sender}`).emit('direct_message_edited', populated);
        callback({ success: true, message: populated });
      } catch (err) {
        callback({ success: false, error: err.message });
      }
    });

    // Disconnect cleanup
    socket.on('disconnect', () => {
      activeDirectChats.delete(socket.id);
      const uidStr = String(user._id);
      const userSockets = onlineUserSockets.get(uidStr);
      if (userSockets) {
        userSockets.delete(socket.id);
        if (userSockets.size === 0) {
          onlineUserSockets.delete(uidStr);
        }
      }
      for (const [locId, sockets] of localityActiveSockets.entries()) {
        if (sockets.has(socket.id)) {
          sockets.delete(socket.id);
          io.to(`locality:${locId}`).emit('locality_presence', {
            localityId: locId,
            activeMemberCount: sockets.size
          });
        }
      }
    });
  });

  return io;
};

export const getIO = () => {
  return io;
};
