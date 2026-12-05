import { configureStore } from '@reduxjs/toolkit';
import authReducer from './slices/authSlice.js';
import profileReducer from './slices/profileSlice.js';
import reportsReducer from './slices/reportsSlice.js';
import localityReducer from './slices/localitySlice.js';
import notificationsReducer from './slices/notificationsSlice.js';
import helpRequestsReducer from './slices/helpRequestsSlice.js';
import chatReducer from './slices/chatSlice.js';
import sosReducer from './slices/sosSlice.js';

export const store = configureStore({
  reducer: {
    auth: authReducer,
    profile: profileReducer,
    reports: reportsReducer,
    locality: localityReducer,
    notifications: notificationsReducer,
    helpRequests: helpRequestsReducer,
    chat: chatReducer,
    sos: sosReducer
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: false
    })
});

export default store;

