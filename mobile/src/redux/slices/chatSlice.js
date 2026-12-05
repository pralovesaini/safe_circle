import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import chatApi from '../../services/chatApi';
import chatSocket from '../../services/chatSocket';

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
      // First try via live socket for sub-second latency
      try {
        const message = await chatSocket.sendMessage(localityId, text, isAnnouncement);
        return message;
      } catch (socketErr) {
        // Fallback to HTTP REST endpoint
        const res = await chatApi.postMessage(localityId, { text, isAnnouncement });
        return res.data.message;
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
  activeMemberCount: 1,
  typingUsers: [], // Array of { userId, userName }
  isLoading: false,
  isSending: false,
  error: null,
  hasMore: false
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
      // Fetch messages
      .addCase(fetchGroupMessages.pending, (state) => {
        state.isLoading = true;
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
      });
  }
});

export const {
  messageReceived,
  presenceReceived,
  typingReceived,
  messageDeletedReceived,
  announcementReceived,
  clearChatError
} = chatSlice.actions;

export default chatSlice.reducer;

