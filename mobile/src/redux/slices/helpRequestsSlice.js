import { createSlice } from '@reduxjs/toolkit';

const initialState = {
  requests: [],
  selectedRequest: null,
  activeOffers: [],
  isLoading: false,
  error: null
};

export const helpRequestsSlice = createSlice({
  name: 'helpRequests',
  initialState,
  reducers: {
    setHelpRequests: (state, action) => {
      state.requests = action.payload;
    },
    addHelpRequest: (state, action) => {
      state.requests.unshift(action.payload);
    },
    setSelectedRequest: (state, action) => {
      state.selectedRequest = action.payload;
    },
    updateRequestStatus: (state, action) => {
      const { id, status } = action.payload;
      const item = state.requests.find((r) => r._id === id);
      if (item) {
        item.status = status;
      }
    },
    setLoading: (state, action) => {
      state.isLoading = action.payload;
    }
  }
});

export const {
  setHelpRequests,
  addHelpRequest,
  setSelectedRequest,
  updateRequestStatus,
  setLoading
} = helpRequestsSlice.actions;

export default helpRequestsSlice.reducer;

