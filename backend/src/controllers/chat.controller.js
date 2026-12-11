import { ChatMessage, Locality, User } from '../models/index.js';
import { validateOutgoingMessage } from '../services/antiSpam.service.js';
import { chatSpamService } from '../ai/services/chatSpam.service.js';
import { getIO, getOnlineUserIds, isUserActivelyInChatWith } from '../services/socket.service.js';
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

    const messageObj = message.toObject();
    const populated = {
      ...messageObj,
      sender: {
        _id: user._id,
        fullName: user.fullName,
        role: user.role,
        verificationStatus: user.verificationStatus
      }
    };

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
    const { DirectMessage, ChatRequest } = await import('../models/index.js');
    const userId = req.user._id;

    const convStats = await DirectMessage.aggregate([
      { $match: { $or: [{ sender: userId }, { recipient: userId }] } },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: '$conversationId',
          lastDoc: { $first: '$$ROOT' },
          unreadCount: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ['$recipient', userId] },
                    { $ne: ['$status', 'READ'] }
                  ]
                },
                1,
                0
              ]
            }
          }
        }
      },
      { $sort: { 'lastDoc.createdAt': -1 } }
    ]);

    const otherUserIds = convStats.map((c) => {
      const m = c.lastDoc;
      return String(m.sender) === String(userId) ? m.recipient : m.sender;
    });

    const [peerUsers, incomingRequestsCount, allRequests] = await Promise.all([
      otherUserIds.length > 0
        ? User.find({ _id: { $in: otherUserIds } })
            .select('fullName role verificationStatus')
            .lean()
        : Promise.resolve([]),
      ChatRequest.countDocuments({ recipient: userId, status: 'PENDING' }),
      ChatRequest.find({
        $or: [{ requester: userId }, { recipient: userId }]
      })
        .populate('requester', 'fullName role verificationStatus')
        .populate('recipient', 'fullName role verificationStatus')
        .lean()
    ]);

    const peerMap = new Map(peerUsers.map((u) => [String(u._id), u]));
    const reqByConv = new Map();
    for (const r of allRequests) {
      reqByConv.set(r.conversationId, r);
    }

    const conversationMap = new Map();

    for (const row of convStats) {
      const msg = row.lastDoc;
      const convId = row._id;
      const otherId = String(msg.sender) === String(userId) ? String(msg.recipient) : String(msg.sender);
      const otherUser = peerMap.get(otherId);
      if (!otherUser) continue;
      const reqDoc = reqByConv.get(convId);

      conversationMap.set(convId, {
        conversationId: convId,
        otherUser,
        user: otherUser,
        lastMessage: {
          id: msg._id,
          text: msg.text,
          senderId: msg.sender,
          status: msg.status,
          createdAt: msg.createdAt
        },
        unreadCount: row.unreadCount || 0,
        connectionStatus: reqDoc ? reqDoc.status : 'ACCEPTED',
        isFriend: reqDoc ? reqDoc.status === 'ACCEPTED' : true
      });
    }

    // Include ACCEPTED friends even if no message has been sent yet
    for (const reqDoc of allRequests) {
      if (reqDoc.status === 'ACCEPTED' && !conversationMap.has(reqDoc.conversationId)) {
        const isReqMe = reqDoc.requester?._id?.toString() === userId.toString();
        const otherUser = isReqMe ? reqDoc.recipient : reqDoc.requester;
        if (otherUser?._id) {
          conversationMap.set(reqDoc.conversationId, {
            conversationId: reqDoc.conversationId,
            otherUser,
            user: otherUser,
            lastMessage: {
              id: reqDoc._id,
              text: 'Connected • Tap to say hello',
              senderId: userId,
              status: 'READ',
              createdAt: reqDoc.respondedAt || reqDoc.updatedAt
            },
            unreadCount: 0,
            connectionStatus: 'ACCEPTED',
            isFriend: true
          });
        }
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
        totalUnreadMessages,
        incomingRequestsCount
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
    const { DirectMessage, ChatRequest, User } = await import('../models/index.js');
    const userId = req.user._id;
    const { recipientId } = req.params;
    const { limit = 50, before } = req.query;

    const convId = getConversationId(userId, recipientId);
    const query = { conversationId: convId };

    if (before) {
      query.createdAt = { $lt: new Date(before) };
    }

    const [recipient, messages, chatRequest] = await Promise.all([
      User.findById(recipientId)
        .select('fullName role verificationStatus isActive')
        .lean(),
      DirectMessage.find(query)
        .sort({ createdAt: -1 })
        .limit(Math.min(parseInt(limit, 10) || 50, 100))
        .populate('sender', 'fullName role verificationStatus')
        .populate('recipient', 'fullName role verificationStatus')
        .lean(),
      ChatRequest.findOne({ conversationId: convId })
        .populate('requester', 'fullName role verificationStatus')
        .populate('recipient', 'fullName role verificationStatus')
        .lean()
    ]);

    if (!recipient) {
      return res.status(404).json({
        success: false,
        message: 'Recipient user not found.'
      });
    }

    const canMessage = chatRequest ? chatRequest.status === 'ACCEPTED' : messages.length > 0;

    // Non-blocking read-receipt mark & socket emit so response returns immediately
    DirectMessage.updateMany(
      {
        conversationId: convId,
        recipient: userId,
        status: { $ne: 'READ' }
      },
      {
        status: 'READ',
        readAt: new Date()
      }
    )
      .then((upd) => {
        if (upd?.modifiedCount > 0) {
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
        }
      })
      .catch(() => {});

    res.status(200).json({
      success: true,
      data: {
        recipient,
        conversationId: convId,
        messages: messages.reverse(),
        count: messages.length,
        chatRequest: chatRequest || null,
        canMessage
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
    const { DirectMessage, ChatRequest, User } = await import('../models/index.js');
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

    const convId = getConversationId(sender._id, recipientId);

    const [recipient, chatRequest] = await Promise.all([
      User.findById(recipientId)
        .select('fullName role verificationStatus isActive blockedUsers')
        .lean(),
      ChatRequest.findOne({ conversationId: convId }).lean()
    ]);

    if (!recipient || !recipient.isActive) {
      return res.status(404).json({
        success: false,
        message: 'Recipient user account not found.'
      });
    }

    // Anti-Spam / Block Check
    if (recipient.blockedUsers && recipient.blockedUsers.some((b) => String(b) === String(sender._id))) {
      return res.status(403).json({
        success: false,
        message: 'Unable to deliver message: this user has blocked communication.'
      });
    }
    if (sender.blockedUsers && sender.blockedUsers.some((b) => String(b) === String(recipientId))) {
      return res.status(403).json({
        success: false,
        message: 'You have blocked this user. Unblock them first to send messages.'
      });
    }

    const hasLegacyMsgs = !chatRequest ? await DirectMessage.exists({ conversationId: convId }) : false;
    if (chatRequest?.status !== 'ACCEPTED' && !hasLegacyMsgs) {
      return res.status(403).json({
        success: false,
        message: 'Chat request must be accepted before sending messages.'
      });
    }

    const message = await DirectMessage.create({
      conversationId: convId,
      sender: sender._id,
      recipient: recipientId,
      text: text.trim(),
      attachments,
      status: 'SENT'
    });

    const populated = {
      ...message.toObject(),
      sender: {
        _id: sender._id,
        fullName: sender.fullName,
        role: sender.role,
        verificationStatus: sender.verificationStatus
      },
      recipient: {
        _id: recipient._id,
        fullName: recipient.fullName,
        role: recipient.role,
        verificationStatus: recipient.verificationStatus
      }
    };

    // Real-time dispatch via Socket.IO
    const io = getIO();
    if (io) {
      io.to(`user:${recipientId}`).emit('receive_direct_message', populated);
      io.to(`user:${sender._id}`).emit('direct_message_sent', populated);
    }

    // Only emit notification if recipient is NOT actively inside this 1-to-1 chat
    if (!isUserActivelyInChatWith(recipientId, sender._id)) {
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
    }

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
 * PATCH /api/chat/messages/:messageId/edit
 * Edit a direct message within 24 hours and preserve edit history
 */
export const editDirectMessage = async (req, res, next) => {
  try {
    const { DirectMessage } = await import('../models/index.js');
    const userId = req.user._id;
    const { messageId } = req.params;
    const trimmed = (req.body?.text || '').trim();

    if (!trimmed) {
      return res.status(400).json({
        success: false,
        message: 'Updated message text is required.'
      });
    }
    if (trimmed.length > 1000) {
      return res.status(400).json({
        success: false,
        message: 'Message cannot exceed 1000 characters.'
      });
    }

    const msg = await DirectMessage.findById(messageId);
    if (!msg) {
      return res.status(404).json({
        success: false,
        message: 'Message not found.'
      });
    }

    if (String(msg.sender) !== String(userId)) {
      return res.status(403).json({
        success: false,
        message: 'Only the message sender can edit this message.'
      });
    }

    const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
    if (Date.now() - new Date(msg.createdAt).getTime() > TWENTY_FOUR_HOURS_MS) {
      return res.status(403).json({
        success: false,
        message: 'Messages can only be edited within 24 hours of sending.'
      });
    }

    if (msg.text !== trimmed) {
      msg.editHistory.push({ text: msg.text, editedAt: new Date() });
      msg.text = trimmed;
      msg.isEdited = true;
      msg.editedAt = new Date();
      await msg.save();
    }

    const populated = await DirectMessage.findById(msg._id)
      .populate('sender', 'fullName role verificationStatus')
      .populate('recipient', 'fullName role verificationStatus');

    const io = getIO();
    if (io) {
      io.to(`user:${msg.recipient}`).emit('direct_message_edited', populated);
      io.to(`user:${msg.sender}`).emit('direct_message_edited', populated);
    }

    res.status(200).json({
      success: true,
      message: 'Message updated successfully.',
      data: { message: populated }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/chat/requests
 * Retrieve incoming and outgoing chat requests for the authenticated user
 */
export const getChatRequests = async (req, res, next) => {
  try {
    const { ChatRequest } = await import('../models/index.js');
    const userId = req.user._id;

    const [incoming, outgoing] = await Promise.all([
      ChatRequest.find({ recipient: userId, status: 'PENDING' })
        .sort({ createdAt: -1 })
        .populate('requester', 'fullName role verificationStatus')
        .populate('recipient', 'fullName role verificationStatus'),
      ChatRequest.find({ requester: userId, status: 'PENDING' })
        .sort({ createdAt: -1 })
        .populate('requester', 'fullName role verificationStatus')
        .populate('recipient', 'fullName role verificationStatus')
    ]);

    res.status(200).json({
      success: true,
      data: {
        incoming,
        outgoing,
        incomingCount: incoming.length
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/chat/requests/:recipientId
 * Send a chat permission request before direct messaging
 */
export const sendChatRequest = async (req, res, next) => {
  try {
    const { ChatRequest, User } = await import('../models/index.js');
    const requester = req.user;
    const { recipientId } = req.params;
    const introMessage = (req.body?.introMessage || req.body?.text || '').trim().slice(0, 500);

    if (String(requester._id) === String(recipientId)) {
      return res.status(400).json({ success: false, message: 'Cannot send a chat request to yourself.' });
    }

    const recipient = await User.findById(recipientId);
    if (!recipient || !recipient.isActive) {
      return res.status(404).json({ success: false, message: 'Recipient user not found.' });
    }

    if (recipient.blockedUsers?.includes(requester._id) || requester.blockedUsers?.includes(recipientId)) {
      return res.status(403).json({ success: false, message: 'Unable to request chat due to user block.' });
    }

    const convId = getConversationId(requester._id, recipientId);
    let chatRequest = await ChatRequest.findOne({ conversationId: convId });

    if (chatRequest) {
      if (chatRequest.status === 'ACCEPTED') {
        const pop = await ChatRequest.findById(chatRequest._id)
          .populate('requester', 'fullName role verificationStatus')
          .populate('recipient', 'fullName role verificationStatus');
        return res.status(200).json({ success: true, data: { chatRequest: pop } });
      }
      if (chatRequest.status === 'PENDING') {
        // If opposite party had already requested me, auto-accept!
        if (String(chatRequest.recipient) === String(requester._id)) {
          chatRequest.status = 'ACCEPTED';
          chatRequest.respondedAt = new Date();
          await chatRequest.save();
          const pop = await ChatRequest.findById(chatRequest._id)
            .populate('requester', 'fullName role verificationStatus')
            .populate('recipient', 'fullName role verificationStatus');
          const io = getIO();
          if (io) {
            io.to(`user:${chatRequest.requester}`).emit('chat_request_updated', pop);
            io.to(`user:${chatRequest.recipient}`).emit('chat_request_updated', pop);
          }
          return res.status(200).json({ success: true, data: { chatRequest: pop } });
        }
        const pop = await ChatRequest.findById(chatRequest._id)
          .populate('requester', 'fullName role verificationStatus')
          .populate('recipient', 'fullName role verificationStatus');
        return res.status(200).json({ success: true, data: { chatRequest: pop } });
      }
      if (chatRequest.status === 'REJECTED') {
        return res.status(403).json({
          success: false,
          message: 'This user declined your previous chat request.'
        });
      }
      if (chatRequest.status === 'UNFRIENDED') {
        chatRequest.requester = requester._id;
        chatRequest.recipient = recipientId;
        chatRequest.status = 'PENDING';
        chatRequest.introMessage = introMessage;
        chatRequest.unfriendedBy = null;
        chatRequest.respondedAt = null;
        await chatRequest.save();
      }
    }

    if (!chatRequest) {
      chatRequest = await ChatRequest.create({
        conversationId: convId,
        requester: requester._id,
        recipient: recipientId,
        status: 'PENDING',
        introMessage
      });
    }

    const populated = await ChatRequest.findById(chatRequest._id)
      .populate('requester', 'fullName role verificationStatus')
      .populate('recipient', 'fullName role verificationStatus');

    const io = getIO();
    if (io) {
      io.to(`user:${recipientId}`).emit('chat_request_received', populated);
      io.to(`user:${requester._id}`).emit('chat_request_updated', populated);
    }

    if (!isUserActivelyInChatWith(recipientId, requester._id)) {
      try {
        const { notificationService } = await import('../services/notification.service.js');
        notificationService.createAndEmit({
          recipient: recipientId,
          actor: requester._id,
          type: 'MESSAGE',
          priority: 'NORMAL',
          title: `Chat Request from ${requester.fullName || 'Neighbor'}`,
          body: introMessage || 'Wants to message you on SafeCircle. Tap to Accept or Decline.',
          data: {
            senderId: String(requester._id),
            senderName: requester.fullName,
            senderRole: requester.role,
            senderVerification: requester.verificationStatus,
            isChatRequest: true
          }
        });
      } catch (e) {}
    }

    res.status(201).json({
      success: true,
      message: 'Chat request sent.',
      data: { chatRequest: populated }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/chat/requests/:peerId/accept
 */
export const acceptChatRequest = async (req, res, next) => {
  try {
    const { ChatRequest, DirectMessage } = await import('../models/index.js');
    const userId = req.user._id;
    const { peerId } = req.params;
    const convId = getConversationId(userId, peerId);

    const chatRequest = await ChatRequest.findOne({ conversationId: convId });
    if (!chatRequest) {
      return res.status(404).json({ success: false, message: 'Chat request not found.' });
    }
    if (String(chatRequest.recipient) !== String(userId)) {
      return res.status(403).json({ success: false, message: 'Only the recipient can accept this chat request.' });
    }

    chatRequest.status = 'ACCEPTED';
    chatRequest.unfriendedBy = null;
    chatRequest.respondedAt = new Date();
    await chatRequest.save();

    // Carry intro message cleanly into chat history on accept if provided and no DMs yet
    if (chatRequest.introMessage) {
      const exists = await DirectMessage.exists({ conversationId: convId });
      if (!exists) {
        await DirectMessage.create({
          conversationId: convId,
          sender: chatRequest.requester,
          recipient: chatRequest.recipient,
          text: chatRequest.introMessage,
          status: 'READ',
          readAt: new Date()
        });
      }
    }

    const populated = await ChatRequest.findById(chatRequest._id)
      .populate('requester', 'fullName role verificationStatus')
      .populate('recipient', 'fullName role verificationStatus');

    const io = getIO();
    if (io) {
      io.to(`user:${chatRequest.requester}`).emit('chat_request_updated', populated);
      io.to(`user:${chatRequest.recipient}`).emit('chat_request_updated', populated);
    }

    if (!isUserActivelyInChatWith(chatRequest.requester, userId)) {
      try {
        const { notificationService } = await import('../services/notification.service.js');
        notificationService.createAndEmit({
          recipient: chatRequest.requester,
          actor: userId,
          type: 'MESSAGE',
          priority: 'NORMAL',
          title: `${req.user.fullName || 'Neighbor'} accepted your chat request`,
          body: 'You can now message directly on SafeCircle.',
          data: {
            senderId: String(userId),
            senderName: req.user.fullName,
            senderRole: req.user.role,
            senderVerification: req.user.verificationStatus
          }
        });
      } catch (e) {}
    }

    res.status(200).json({
      success: true,
      message: 'Chat request accepted.',
      data: { chatRequest: populated }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/chat/requests/:peerId/reject
 */
export const rejectChatRequest = async (req, res, next) => {
  try {
    const { ChatRequest } = await import('../models/index.js');
    const userId = req.user._id;
    const { peerId } = req.params;
    const convId = getConversationId(userId, peerId);

    const chatRequest = await ChatRequest.findOne({ conversationId: convId });
    if (!chatRequest) {
      return res.status(404).json({ success: false, message: 'Chat request not found.' });
    }
    if (String(chatRequest.recipient) !== String(userId)) {
      return res.status(403).json({ success: false, message: 'Only the recipient can decline this chat request.' });
    }

    chatRequest.status = 'REJECTED';
    chatRequest.respondedAt = new Date();
    await chatRequest.save();

    const populated = await ChatRequest.findById(chatRequest._id)
      .populate('requester', 'fullName role verificationStatus')
      .populate('recipient', 'fullName role verificationStatus');

    const io = getIO();
    if (io) {
      io.to(`user:${chatRequest.requester}`).emit('chat_request_updated', populated);
      io.to(`user:${chatRequest.recipient}`).emit('chat_request_updated', populated);
    }

    res.status(200).json({
      success: true,
      message: 'Chat request declined.',
      data: { chatRequest: populated }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/chat/friends/:peerId
 * Unfriend a connected user so direct messaging is gated by a new chat request
 */
export const unfriendUser = async (req, res, next) => {
  try {
    const { ChatRequest, User: UserModel } = await import('../models/index.js');
    const userId = req.user._id;
    const { peerId } = req.params;

    if (String(userId) === String(peerId)) {
      return res.status(400).json({ success: false, message: 'Cannot unfriend yourself.' });
    }

    const peer = await UserModel.findById(peerId);
    if (!peer) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const convId = getConversationId(userId, peerId);
    const populated = await ChatRequest.findOneAndUpdate(
      { conversationId: convId },
      {
        $set: {
          status: 'UNFRIENDED',
          unfriendedBy: userId,
          respondedAt: new Date()
        },
        $setOnInsert: {
          conversationId: convId,
          requester: userId,
          recipient: peerId,
          introMessage: ''
        }
      },
      { upsert: true, new: true }
    )
      .populate('requester', 'fullName role verificationStatus')
      .populate('recipient', 'fullName role verificationStatus');

    const io = getIO();
    if (io) {
      io.to(`user:${userId}`).emit('chat_request_updated', populated);
      io.to(`user:${peerId}`).emit('chat_request_updated', populated);
    }

    res.status(200).json({
      success: true,
      message: 'Friend removed.',
      data: { chatRequest: populated }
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

