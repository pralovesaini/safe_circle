import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import noticeApi from '../../services/noticeApi';
import notificationApi from '../../services/notificationApi';

export const fetchNotices = createAsyncThunk(
  'notifications/fetchNotices',
  async (params = {}, { rejectWithValue }) => {
    try {
      const normalized = typeof params === 'string' ? { locality: params } : params;
      const res = await noticeApi.getNotices(normalized);
      return res?.data?.notices || [];
    } catch (error) {
      return rejectWithValue(error.message || 'Failed to fetch community notices.');
    }
  }
);

export const fetchNotifications = createAsyncThunk(
  'notifications/fetchNotifications',
  async (params = {}, { rejectWithValue }) => {
    try {
      const res = await notificationApi.getNotifications(params);
      return res?.data || { notifications: [], unreadCount: 0 };
    } catch (error) {
      return rejectWithValue(error.message || 'Failed to fetch notifications.');
    }
  }
);

export const markNotificationReadThunk = createAsyncThunk(
  'notifications/markNotificationRead',
  async (notificationId) => {
    await notificationApi.markAsRead(notificationId).catch(() => {});
    return String(notificationId);
  }
);

export const markAllNotificationsReadThunk = createAsyncThunk(
  'notifications/markAllNotificationsRead',
  async () => {
    await notificationApi.markAllAsRead().catch(() => {});
    return true;
  }
);

const initialState = {
  notices: [],
  items: [],
  unreadCount: 0,
  liveBanner: null,
  isLoading: false,
  error: null
};

export const notificationsSlice = createSlice({
  name: 'notifications',
  initialState,
  reducers: {
    receiveRealtimeNotification: (state, action) => {
      const notif = action.payload;
      if (!notif) return;
      const id = String(notif.id || notif._id || `rt_${Date.now()}`);
      const exists = state.items.some((i) => String(i.id || i._id) === id);
      const entry = {
        ...notif,
        id,
        _id: notif._id || id,
        isRead: Boolean(notif.isRead),
        createdAt: notif.createdAt || new Date().toISOString()
      };
      if (!exists) {
        state.items.unshift(entry);
        if (!entry.isRead) {
          state.unreadCount += 1;
        }
        state.liveBanner = entry;
      }
    },
    dismissLiveBanner: (state) => {
      state.liveBanner = null;
    },
    markAllAsRead: (state) => {
      state.items = state.items.map((n) => ({ ...n, isRead: true }));
      state.unreadCount = 0;
    },
    clearNoticeError: (state) => {
      state.error = null;
    }
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchNotices.pending, (state) => {
        state.error = null;
      })
      .addCase(fetchNotices.fulfilled, (state, action) => {
        state.notices = Array.isArray(action.payload) ? action.payload : [];
      })
      .addCase(fetchNotifications.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(fetchNotifications.fulfilled, (state, action) => {
        state.isLoading = false;
        const list = Array.isArray(action.payload?.notifications) ? action.payload.notifications : [];
        state.items = list;
        state.unreadCount =
          typeof action.payload?.unreadCount === 'number'
            ? action.payload.unreadCount
            : list.filter((n) => !n.isRead).length;
      })
      .addCase(fetchNotifications.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload;
      })
      .addCase(markNotificationReadThunk.fulfilled, (state, action) => {
        const targetId = action.payload;
        let decremented = false;
        state.items = state.items.map((n) => {
          if (String(n.id || n._id) === targetId && !n.isRead) {
            decremented = true;
            return { ...n, isRead: true };
          }
          return n;
        });
        if (decremented && state.unreadCount > 0) {
          state.unreadCount -= 1;
        }
      })
      .addCase(markAllNotificationsReadThunk.fulfilled, (state) => {
        state.items = state.items.map((n) => ({ ...n, isRead: true }));
        state.unreadCount = 0;
      });
  }
});

export const {
  receiveRealtimeNotification,
  dismissLiveBanner,
  markAllAsRead,
  clearNoticeError
} = notificationsSlice.actions;

export default notificationsSlice.reducer;
