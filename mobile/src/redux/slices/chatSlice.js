import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import chatApi from '../../services/chatApi';
import chatSocket from '../../services/chatSocket';

export const fetchDirectConversations = createAsyncThunk(
  'chat/fetchDirectConversations',
  async (_, { rejectWithValue }) => {
    try {
      const res = await chatApi.getDirectConversations();
      return res?.data?.data || res?.data || res;
    } catch (error) {
      return rejectWithValue(error.message || 'Failed to fetch direct conversations');
    }
  }
);

export const fetchGroupInfo = createAsyncThunk('chat/fetchGroupInfo', async (_, { rejectWithValue }) => {
  try {
    const res = await chatApi.getGroupInfo();
    return res.data.group;
  } catch (error) {
    return rejectWithValue(error.message || 'Failed to fetch locality group details');
  }
});

export const fetchGroupMessages = createAsyncThunk(
  'chat/fetchGroupMessages',
  async ({ groupId, before }, { rejectWithValue }) => {
    try {
      const res = await chatApi.getGroupMessages(groupId, { before });
      return res.data;
    } catch (error) {
      return rejectWithValue(error.message || 'Failed to fetch messages');
    }
  }
);

export const sendChatMessage = createAsyncThunk(
  'chat/sendChatMessage',
  async ({ localityId, text, isAnnouncement }, { rejectWithValue }) => {
    try {
      // First try via live socket for sub-second latency (3s ack timeout)
      try {
        await chatSocket.connect();
        const message = await chatSocket.sendMessage(localityId, text, isAnnouncement);
        return message;
      } catch (socketErr) {
        // Fallback to HTTP REST endpoint
        const res = await chatApi.postMessage(localityId, { text, isAnnouncement });
        const saved = res?.data?.data?.message || res?.data?.message || res?.message;
        if (!saved?._id) {
          throw new Error('Server did not confirm group message save.');
        }
        return saved;
      }
    } catch (error) {
      return rejectWithValue(error.message || 'Failed to send message');
    }
  }
);

export const reportChatMessage = createAsyncThunk(
  'chat/reportChatMessage',
  async ({ messageId, reason }, { rejectWithValue }) => {
    try {
      await chatApi.reportMessage(messageId, reason);
      return { messageId };
    } catch (error) {
      return rejectWithValue(error.message || 'Failed to report message');
    }
  }
);

export const deleteChatMessage = createAsyncThunk(
  'chat/deleteChatMessage',
  async ({ messageId, reason }, { rejectWithValue }) => {
    try {
      await chatApi.deleteMessage(messageId, reason);
      return { messageId, reason };
    } catch (error) {
      return rejectWithValue(error.message || 'Failed to delete message');
    }
  }
);

export const blockChatUser = createAsyncThunk('chat/blockChatUser', async (userId, { rejectWithValue }) => {
  try {
    await chatApi.blockUser(userId);
    return { userId };
  } catch (error) {
    return rejectWithValue(error.message || 'Failed to block user');
  }
});

const initialState = {
  groupInfo: null,
  messages: [],
  conversations: [],
  directMessagesByPeer: {},
  directRequests: { incoming: [], outgoing: [] },
  unreadChatUsersCount: 0,
  unreadChatMessagesCount: 0,
  incomingRequestsCount: 0,
  activeDirectChatPeerId: null,
  activeMemberCount: 1,
  typingUsers: [], // Array of { userId, userName }
  isLoading: false,
  isSending: false,
  error: null,
  hasMore: false
};

const recomputeUnreadCounts = (state) => {
  state.unreadChatUsersCount = state.conversations.filter((c) => (c.unreadCount || 0) > 0).length;
  state.unreadChatMessagesCount = state.conversations.reduce((acc, c) => acc + (c.unreadCount || 0), 0);
};

export const chatSlice = createSlice({
  name: 'chat',
  initialState,
  reducers: {
    messageReceived: (state, action) => {
      const msg = action.payload;
      const exists = state.messages.some((m) => m._id === msg._id);
      if (!exists) {
        state.messages.push(msg);
      }
    },
    presenceReceived: (state, action) => {
      if (action.payload?.activeMemberCount !== undefined) {
        state.activeMemberCount = action.payload.activeMemberCount;
      }
    },
    typingReceived: (state, action) => {
      const { userId, userName, isTyping } = action.payload;
      if (isTyping) {
        if (!state.typingUsers.some((u) => u.userId === userId)) {
          state.typingUsers.push({ userId, userName });
        }
      } else {
        state.typingUsers = state.typingUsers.filter((u) => u.userId !== userId);
      }
    },
    messageDeletedReceived: (state, action) => {
      const { messageId, deletedReason } = action.payload;
      const target = state.messages.find((m) => m._id === messageId);
      if (target) {
        target.isDeleted = true;
        target.text = '[This message was removed]';
        target.deletedReason = deletedReason;
      }
    },
    announcementReceived: (state, action) => {
      const announcement = action.payload;
      if (state.groupInfo) {
        if (!state.groupInfo.pinnedAnnouncements) state.groupInfo.pinnedAnnouncements = [];
        state.groupInfo.pinnedAnnouncements.unshift(announcement);
      }
    },
    clearChatError: (state) => {
      state.error = null;
    },
    setActiveDirectChatPeer: (state, action) => {
      state.activeDirectChatPeerId = action.payload ? String(action.payload) : null;
    },
    setDirectThreadCache: (state, action) => {
      const { peerId, messages, chatRequest, canMessage } = action.payload || {};
      if (!peerId) return;
      const key = String(peerId);
      const prev = state.directMessagesByPeer[key] || {};
      state.directMessagesByPeer[key] = {
        messages: Array.isArray(messages) ? messages : prev.messages || [],
        chatRequest: chatRequest !== undefined ? chatRequest : prev.chatRequest ?? null,
        canMessage: typeof canMessage === 'boolean' ? canMessage : prev.canMessage ?? true,
        updatedAt: Date.now()
      };
    },
    setChatRequestsCache: (state, action) => {
      const { incoming, outgoing } = action.payload || {};
      if (Array.isArray(incoming)) state.directRequests.incoming = incoming;
      if (Array.isArray(outgoing)) state.directRequests.outgoing = outgoing;
    },
    directMessageReceived: (state, action) => {
      const { message, currentUserId } = action.payload || {};
      if (!message) return;
      const senderObj = message.sender;
      const senderId = String(senderObj?._id || senderObj || '');
      if (!senderId || (currentUserId && senderId === String(currentUserId))) return;

      const convId = message.conversationId;
      const existingIdx = state.conversations.findIndex(
        (c) =>
          (convId && c.conversationId === convId) ||
          String(c.otherUser?._id || c.user?._id || '') === senderId
      );

      if (existingIdx >= 0) {
        const existing = state.conversations[existingIdx];
        const updated = {
          ...existing,
          lastMessage: {
            id: message._id,
            text: message.text,
            senderId,
            status: message.status,
            createdAt: message.createdAt || new Date().toISOString()
          },
          unreadCount: (existing.unreadCount || 0) + 1
        };
        state.conversations.splice(existingIdx, 1);
        state.conversations.unshift(updated);
      } else {
        state.conversations.unshift({
          conversationId: convId || `${senderId}_${currentUserId || 'me'}`,
          otherUser: typeof senderObj === 'object' ? senderObj : { _id: senderId, fullName: 'Neighbor' },
          user: typeof senderObj === 'object' ? senderObj : { _id: senderId, fullName: 'Neighbor' },
          lastMessage: {
            id: message._id,
            text: message.text,
            senderId,
            status: message.status,
            createdAt: message.createdAt || new Date().toISOString()
          },
          unreadCount: 1
        });
      }
      recomputeUnreadCounts(state);
      const cached = state.directMessagesByPeer[senderId];
      if (cached && Array.isArray(cached.messages)) {
        if (!cached.messages.some((m) => String(m._id) === String(message._id))) {
          cached.messages.push(message);
        }
      }
    },
    directConversationRead: (state, action) => {
      const peerId = String(action.payload || '');
      if (!peerId) return;
      state.conversations = state.conversations.map((c) => {
        const otherId = String(c.otherUser?._id || c.user?._id || '');
        if (otherId === peerId) {
          return { ...c, unreadCount: 0 };
        }
        return c;
      });
      recomputeUnreadCounts(state);
    }
  },
  extraReducers: (builder) => {
    builder
      // Group info
      .addCase(fetchGroupInfo.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(fetchGroupInfo.fulfilled, (state, action) => {
        state.isLoading = false;
        state.groupInfo = action.payload;
      })
      .addCase(fetchGroupInfo.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload;
      })
      // Fetch messages (only block with spinner on initial empty load)
      .addCase(fetchGroupMessages.pending, (state) => {
        if (state.messages.length === 0) {
          state.isLoading = true;
        }
        state.error = null;
      })
      .addCase(fetchGroupMessages.fulfilled, (state, action) => {
        state.isLoading = false;
        state.messages = action.payload.messages;
        state.hasMore = action.payload.hasMore;
      })
      .addCase(fetchGroupMessages.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload;
      })
      // Send message
      .addCase(sendChatMessage.pending, (state) => {
        state.isSending = true;
        state.error = null;
      })
      .addCase(sendChatMessage.fulfilled, (state, action) => {
        state.isSending = false;
        const exists = state.messages.some((m) => m._id === action.payload._id);
        if (!exists) {
          state.messages.push(action.payload);
        }
      })
      .addCase(sendChatMessage.rejected, (state, action) => {
        state.isSending = false;
        state.error = action.payload;
      })
      // Block user
      .addCase(blockChatUser.fulfilled, (state, action) => {
        state.messages = state.messages.filter(
          (m) => m.sender?._id?.toString() !== action.payload.userId.toString()
        );
      })
      // Delete message
      .addCase(deleteChatMessage.fulfilled, (state, action) => {
        const target = state.messages.find((m) => m._id === action.payload.messageId);
        if (target) {
          target.isDeleted = true;
          target.text = '[This message was removed]';
        }
      })
      // Direct conversations + unread chat user counters
      .addCase(fetchDirectConversations.fulfilled, (state, action) => {
        const list = Array.isArray(action.payload?.conversations) ? action.payload.conversations : [];
        state.conversations = list;
        state.unreadChatUsersCount =
          typeof action.payload?.unreadUsersCount === 'number'
            ? action.payload.unreadUsersCount
            : list.filter((c) => (c.unreadCount || 0) > 0).length;
        state.unreadChatMessagesCount =
          typeof action.payload?.totalUnreadMessages === 'number'
            ? action.payload.totalUnreadMessages
            : list.reduce((acc, c) => acc + (c.unreadCount || 0), 0);
        if (typeof action.payload?.incomingRequestsCount === 'number') {
          state.incomingRequestsCount = action.payload.incomingRequestsCount;
        }
      });
  }
});

export const {
  messageReceived,
  presenceReceived,
  typingReceived,
  messageDeletedReceived,
  announcementReceived,
  clearChatError,
  setActiveDirectChatPeer,
  setDirectThreadCache,
  setChatRequestsCache,
  directMessageReceived,
  directConversationRead
} = chatSlice.actions;

export default chatSlice.reducer;

