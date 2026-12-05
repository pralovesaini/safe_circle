import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import noticeApi from '../../services/noticeApi';

export const fetchNotices = createAsyncThunk('notifications/fetchNotices', async (params = {}, { rejectWithValue }) => {
  try {
    const res = await noticeApi.getNotices(params);
    return res.data.notices;
  } catch (error) {
    return rejectWithValue(error.message || 'Failed to fetch community notices.');
  }
});

const initialState = {
  notices: [],
  unreadCount: 0,
  isLoading: false,
  error: null
};

export const notificationsSlice = createSlice({
  name: 'notifications',
  initialState,
  reducers: {
    markAllAsRead: (state) => {
      state.unreadCount = 0;
    },
    clearNoticeError: (state) => {
      state.error = null;
    }
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchNotices.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(fetchNotices.fulfilled, (state, action) => {
        state.isLoading = false;
        state.notices = action.payload;
        state.unreadCount = action.payload.length;
      })
      .addCase(fetchNotices.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload;
      });
  }
});

export const { markAllAsRead, clearNoticeError } = notificationsSlice.actions;
export default notificationsSlice.reducer;
