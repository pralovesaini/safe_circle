import { createSlice } from '@reduxjs/toolkit';

const initialState = {
  activeAlerts: [],
  currentAlert: null,
  conversation: {
    messages: [],
    loading: false
  },
  nearbyUsers: [],
  policeStations: [],
  isSharingLocation: false,
  loading: false,
  error: null
};

export const sosSlice = createSlice({
  name: 'sos',
  initialState,
  reducers: {
    setActiveAlerts: (state, action) => {
      state.activeAlerts = action.payload;
    },
    setCurrentAlert: (state, action) => {
      state.currentAlert = action.payload;
    },
    setConversationMessages: (state, action) => {
      state.conversation.messages = action.payload;
    },
    addConversationMessage: (state, action) => {
      const msg = action.payload;
      if (!msg) return;
      if (msg._id && state.conversation.messages.some((m) => String(m._id) === String(msg._id))) {
        return;
      }
      state.conversation.messages.push(msg);
    },
    setNearbyUsers: (state, action) => {
      state.nearbyUsers = action.payload;
    },
    setPoliceStations: (state, action) => {
      state.policeStations = action.payload;
    },
    setLocationSharing: (state, action) => {
      state.isSharingLocation = action.payload;
    },
    setLoading: (state, action) => {
      state.loading = action.payload;
    },
    setError: (state, action) => {
      state.error = action.payload;
    },
    clearCurrentAlert: (state) => {
      state.currentAlert = null;
      state.conversation = { messages: [], loading: false };
    }
  }
});

export const {
  setActiveAlerts,
  setCurrentAlert,
  setConversationMessages,
  addConversationMessage,
  setNearbyUsers,
  setPoliceStations,
  setLocationSharing,
  setLoading,
  setError,
  clearCurrentAlert
} = sosSlice.actions;

export default sosSlice.reducer;

