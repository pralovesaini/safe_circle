import { ChatMessage, Locality, User } from '../models/index.js';
import { validateOutgoingMessage } from '../services/antiSpam.service.js';
import { chatSpamService } from '../ai/services/chatSpam.service.js';
import { getIO, getOnlineUserIds } from '../services/socket.service.js';
import { USER_ROLES } from '../constants/roles.js';

/**
 * GET /api/chat/groups
 * Retrieve current user's locality chat group metadata
 */
export const getUserChatGroup = async (req, res, next) => {
  try {
    const user = req.user;
    if (!user.locality) {
      return res.status(400).json({
        success: false,
        message: 'You have not joined a locality yet. Please select a locality first.'
      });
    }

    const locality = await Locality.findById(user.locality);
    if (!locality) {
      return res.status(404).json({
        success: false,
        message: 'Locality not found.'
      });
    }

    // Fetch pinned announcements
    const pinnedAnnouncements = await ChatMessage.find({
      locality: locality._id,
      isPinned: true,
      isDeleted: false
    })
      .populate('sender', 'fullName role verificationStatus')
      .sort({ createdAt: -1 })
      .limit(3);

    // Count verified members in this locality
    const verifiedMemberCount = await User.countDocuments({
      locality: locality._id,
      verificationStatus: 'VERIFIED',
      isActive: true
    });

    res.status(200).json({
      success: true,
      data: {
        group: {
          id: locality._id,
          localityId: locality._id,
          name: `${locality.name} Verified Safety Circle`,
          areaCode: locality.areaCode,
          verifiedMemberCount,
          pinnedAnnouncements,
          userVerificationStatus: user.verificationStatus,
          canChat: user.verificationStatus === 'VERIFIED'
        }
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/chat/groups/:groupId/messages
 * Retrieve paginated message history for locality
 */
export const getGroupMessages = async (req, res, next) => {
  try {
    const { groupId } = req.params;
    const { before, limit = 50 } = req.query;
    const user = req.user;

    // Strict Security 1: Verification status check
    if (user.verificationStatus !== 'VERIFIED') {
      return res.status(403).json({
        success: false,
        message: 'Access restricted: Only citizens with verified status can access the locality group chat.'
      });
    }

    // Strict Security 2: Locality authorization check
    const userLocalityId = user.locality?._id ? user.locality._id.toString() : user.locality?.toString();
    const isStaff = [USER_ROLES.MODERATOR, USER_ROLES.POLICE_ADMIN].includes(user.role);

    if (!isStaff && userLocalityId !== groupId) {
      return res.status(403).json({
        success: false,
        message: 'Unauthorized: You can only view chat messages for your own locality.'
      });
    }

    const query = {
      locality: groupId
    };

    // Filter out messages from blocked users
    if (user.blockedUsers && user.blockedUsers.length > 0) {
      query.sender = { $nin: user.blockedUsers };
    }

    if (before) {
      query.createdAt = { $lt: new Date(before) };
    }

    const messages = await ChatMessage.find(query)
      .populate('sender', 'fullName role verificationStatus')
      .sort({ createdAt: -1 })
      .limit(Math.min(parseInt(limit, 10) || 50, 100));

    // Reverse to chronological order for client display
    const chronologicalMessages = messages.reverse().map((msg) => {
      const obj = msg.toObject();
      if (obj.isDeleted && !isStaff) {
        obj.text = '[This message was removed]';
      }
      return obj;
    });

    res.status(200).json({
      success: true,
      data: {
        messages: chronologicalMessages,
        hasMore: messages.length >= (parseInt(limit, 10) || 50)
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/chat/groups/:groupId/messages
 * Post a new message via REST (fallback or standard HTTP post)
 */
export const postGroupMessage = async (req, res, next) => {
  try {
    const { groupId } = req.params;
    const { text, isAnnouncement } = req.body;
    const user = req.user;

    // Security check: Verification
    if (user.verificationStatus !== 'VERIFIED') {
      return res.status(403).json({
        success: false,
        message: 'Only verified citizens can post messages in the locality group chat.'
      });
    }

    // Security check: Locality
    const userLocalityId = user.locality?._id ? user.locality._id.toString() : user.locality?.toString();
    const isStaff = [USER_ROLES.MODERATOR, USER_ROLES.POLICE_ADMIN].includes(user.role);

    if (!isStaff && userLocalityId !== groupId) {
      return res.status(403).json({
        success: false,
        message: 'Unauthorized: You can only post in your assigned locality.'
      });
    }

    // AI Chat Spam & Rate Limit validation
    const spamEvaluation = await chatSpamService.evaluate(user, text);

    const messageType = isAnnouncement && isStaff ? 'ANNOUNCEMENT' : 'STANDARD';

    const message = await ChatMessage.create({
      locality: groupId,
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

    const populated = await ChatMessage.findById(message._id).populate(
      'sender',
      'fullName role verificationStatus'
    );

    // Emit via Socket.IO if initialized
    const io = getIO();
    if (io) {
      io.to(`locality:${groupId}`).emit('receive_message', populated);
    }

    res.status(201).json({
      success: true,
      data: {
        message: populated
      }
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message
    });
  }
};

/**
 * POST /api/chat/messages/:messageId/report
 * Report a message for spam or violation
 */
export const reportMessage = async (req, res, next) => {
  try {
    const { messageId } = req.params;
    const { reason } = req.body;
    const user = req.user;

    if (!reason || !reason.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a reason for reporting this message.'
      });
    }

    const message = await ChatMessage.findById(messageId);
    if (!message) {
      return res.status(404).json({
        success: false,
        message: 'Message not found.'
      });
    }

    // Add report
    message.reports.push({
      reportedBy: user._id,
      reason: reason.trim()
    });
    await message.save();

    const io = getIO();
    if (io) {
      io.to(`locality:${message.locality}`).emit('message_reported', {
        messageId: message._id,
        reportCount: message.reports.length
      });
    }

    res.status(200).json({
      success: true,
      message: 'Message report submitted for moderator review.'
    });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/chat/messages/:messageId
 * Remove an inappropriate or author message
 */
export const deleteMessage = async (req, res, next) => {
  try {
    const { messageId } = req.params;
    const { reason } = req.body || {};
    const user = req.user;

    const message = await ChatMessage.findById(messageId);
    if (!message) {
      return res.status(404).json({
        success: false,
        message: 'Message not found.'
      });
    }

    const isAuthor = message.sender.toString() === user._id.toString();
    const isStaff = [USER_ROLES.MODERATOR, USER_ROLES.POLICE_ADMIN].includes(user.role);

    if (!isAuthor && !isStaff) {
      return res.status(403).json({
        success: false,
        message: 'You are not authorized to delete this message.'
      });
    }

    message.isDeleted = true;
    message.deletedBy = user._id;
    message.deletedReason = reason || (isAuthor ? 'Deleted by author' : 'Removed by moderator');
    await message.save();

    const io = getIO();
    if (io) {
      io.to(`locality:${message.locality}`).emit('message_deleted', {
        messageId: message._id,
        deletedReason: message.deletedReason
      });
    }

    res.status(200).json({
      success: true,
      message: 'Message removed successfully.'
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Helper to compute deterministic conversation ID between two users
 */
const getConversationId = (userIdA, userIdB) => {
  return [userIdA.toString(), userIdB.toString()].sort().join('_');
};

/**
 * GET /api/chat/conversations
 * List user's active direct message conversations with last message, unread count & user details
 */
export const getDirectConversations = async (req, res, next) => {
  try {
    const { DirectMessage } = await import('../models/index.js');
    const userId = req.user._id;

    // Find all messages involving this user
    const messages = await DirectMessage.find({
      $or: [{ sender: userId }, { recipient: userId }]
    })
      .sort({ createdAt: -1 })
      .populate('sender', 'fullName role verificationStatus')
      .populate('recipient', 'fullName role verificationStatus');

    const conversationMap = new Map();

    for (const msg of messages) {
      const convId = msg.conversationId;
      if (!conversationMap.has(convId)) {
        const otherUser =
          msg.sender._id.toString() === userId.toString() ? msg.recipient : msg.sender;

        conversationMap.set(convId, {
          conversationId: convId,
          otherUser,
          user: otherUser,
          lastMessage: {
            id: msg._id,
            text: msg.text,
            senderId: msg.sender._id,
            status: msg.status,
            createdAt: msg.createdAt
          },
          unreadCount: 0
        });
      }

      // Count unread messages received by this user
      if (
        msg.recipient._id.toString() === userId.toString() &&
        msg.status !== 'READ'
      ) {
        const conv = conversationMap.get(convId);
        conv.unreadCount += 1;
      }
    }

    const conversations = Array.from(conversationMap.values());
    const unreadUsersCount = conversations.filter((c) => c.unreadCount > 0).length;
    const totalUnreadMessages = conversations.reduce((sum, c) => sum + c.unreadCount, 0);

    res.status(200).json({
      success: true,
      data: {
        conversations,
        total: conversations.length,
        unreadUsersCount,
        totalUnreadMessages
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/chat/direct/:recipientId
 * Retrieve paginated one-to-one message history with another user
 */
export const getDirectMessages = async (req, res, next) => {
  try {
    const { DirectMessage, User } = await import('../models/index.js');
    const userId = req.user._id;
    const { recipientId } = req.params;
    const { limit = 50, before } = req.query;

    const recipient = await User.findById(recipientId).select(
      'fullName role verificationStatus isActive'
    );
    if (!recipient) {
      return res.status(404).json({
        success: false,
        message: 'Recipient user not found.'
      });
    }

    const convId = getConversationId(userId, recipientId);
    const query = { conversationId: convId };

    if (before) {
      query.createdAt = { $lt: new Date(before) };
    }

    const messages = await DirectMessage.find(query)
      .sort({ createdAt: -1 })
      .limit(Math.min(parseInt(limit, 10) || 50, 100))
      .populate('sender', 'fullName role verificationStatus')
      .populate('recipient', 'fullName role verificationStatus');

    // Auto mark received unread messages as READ
    await DirectMessage.updateMany(
      {
        conversationId: convId,
        recipient: userId,
        status: { $ne: 'READ' }
      },
      {
        status: 'READ',
        readAt: new Date()
      }
    );

    // Notify other user via socket of read receipt
    const io = getIO();
    if (io) {
      const readPayload = {
        conversationId: convId,
        readBy: userId,
        peerId: recipientId,
        readAt: new Date()
      };
      io.to(`user:${recipientId}`).emit('direct_messages_read', readPayload);
      io.to(`user:${userId}`).emit('direct_messages_read', readPayload);
    }

    res.status(200).json({
      success: true,
      data: {
        recipient,
        conversationId: convId,
        messages: messages.reverse(),
        count: messages.length
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/chat/direct/:recipientId
 * Send a 1-to-1 direct message with delivery receipts & anti-spam validation
 */
export const sendDirectMessage = async (req, res, next) => {
  try {
    const { DirectMessage, User } = await import('../models/index.js');
    const sender = req.user;
    const { recipientId } = req.params;
    const { text, attachments = [] } = req.body;

    if (!text || !text.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Message text is required.'
      });
    }

    if (sender._id.toString() === recipientId.toString()) {
      return res.status(400).json({
        success: false,
        message: 'You cannot send direct messages to yourself.'
      });
    }

    const recipient = await User.findById(recipientId);
    if (!recipient || !recipient.isActive) {
      return res.status(404).json({
        success: false,
        message: 'Recipient user account not found.'
      });
    }

    // Anti-Spam / Block Check
    if (recipient.blockedUsers && recipient.blockedUsers.includes(sender._id)) {
      return res.status(403).json({
        success: false,
        message: 'Unable to deliver message: this user has blocked communication.'
      });
    }
    if (sender.blockedUsers && sender.blockedUsers.includes(recipientId)) {
      return res.status(403).json({
        success: false,
        message: 'You have blocked this user. Unblock them first to send messages.'
      });
    }

    const convId = getConversationId(sender._id, recipientId);

    const message = await DirectMessage.create({
      conversationId: convId,
      sender: sender._id,
      recipient: recipientId,
      text: text.trim(),
      attachments,
      status: 'SENT'
    });

    const populated = await DirectMessage.findById(message._id)
      .populate('sender', 'fullName role verificationStatus')
      .populate('recipient', 'fullName role verificationStatus');

    // Real-time dispatch via Socket.IO
    const io = getIO();
    if (io) {
      io.to(`user:${recipientId}`).emit('receive_direct_message', populated);
      io.to(`user:${sender._id}`).emit('direct_message_sent', populated);
    }

    try {
      const { notificationService } = await import('../services/notification.service.js');
      notificationService.createAndEmit({
        recipient: recipientId,
        actor: sender._id,
        type: 'MESSAGE',
        priority: 'NORMAL',
        title: `New message from ${sender.fullName || 'Neighbor'}`,
        body: text.trim().slice(0, 140),
        data: {
          senderId: String(sender._id),
          senderName: sender.fullName,
          senderRole: sender.role,
          senderVerification: sender.verificationStatus
        }
      });
    } catch (e) {}

    res.status(201).json({
      success: true,
      message: 'Direct message sent successfully.',
      data: { message: populated }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/chat/direct/:recipientId/read
 * Explicitly mark all incoming messages from recipient as read
 */
export const markDirectMessagesRead = async (req, res, next) => {
  try {
    const { DirectMessage } = await import('../models/index.js');
    const userId = req.user._id;
    const { recipientId } = req.params;
    const convId = getConversationId(userId, recipientId);

    const result = await DirectMessage.updateMany(
      {
        conversationId: convId,
        recipient: userId,
        status: { $ne: 'READ' }
      },
      {
        status: 'READ',
        readAt: new Date()
      }
    );

    const io = getIO();
    if (io) {
      const readPayload = {
        conversationId: convId,
        readBy: userId,
        peerId: recipientId,
        readAt: new Date()
      };
      io.to(`user:${recipientId}`).emit('direct_messages_read', readPayload);
      io.to(`user:${userId}`).emit('direct_messages_read', readPayload);
    }

    res.status(200).json({
      success: true,
      message: 'Messages marked as read.',
      data: { modifiedCount: result.modifiedCount }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/chat/locality/:localityId/members
 * Retrieve members of a locality chat group with roles & verification status
 */
export const getLocalityGroupMembers = async (req, res, next) => {
  try {
    const { localityId } = req.params;
    const onlineIds = getOnlineUserIds();
    const membersRaw = await User.find({
      locality: localityId,
      isActive: true
    })
      .select('fullName role verificationStatus locationSharing createdAt')
      .sort({ role: 1, fullName: 1 })
      .lean();

    const members = membersRaw
      .map((m) => ({
        ...m,
        isOnline: onlineIds.has(String(m._id))
      }))
      .sort((a, b) => {
        const aScore = (a.isOnline ? 2 : 0) + (a.verificationStatus === 'VERIFIED' ? 1 : 0);
        const bScore = (b.isOnline ? 2 : 0) + (b.verificationStatus === 'VERIFIED' ? 1 : 0);
        return bScore - aScore;
      });

    res.status(200).json({
      success: true,
      data: {
        members,
        onlineCount: members.filter((m) => m.isOnline).length,
        total: members.length
      }
    });
  } catch (error) {
    next(error);
  }
};

