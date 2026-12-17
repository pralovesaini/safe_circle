import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import authApi from '../../services/authApi';
import chatApi from '../../services/chatApi';
import secureStorage from '../../services/secureStorage';
import { STORAGE_KEYS } from '../../constants';

// Async Thunks
export const loginUser = createAsyncThunk('auth/loginUser', async (credentials, { rejectWithValue }) => {
  try {
    const res = await authApi.login(credentials);
    const { token, user } = res.data;
    await secureStorage.setItem(STORAGE_KEYS.AUTH_TOKEN, token);
    await secureStorage.setItem(STORAGE_KEYS.USER_DATA, user);
    return { token, user };
  } catch (error) {
    return rejectWithValue(error.message || 'Login failed. Please check your credentials.');
  }
});

export const registerUser = createAsyncThunk('auth/registerUser', async (formData, { rejectWithValue }) => {
  try {
    const res = await authApi.register(formData);
    const { token, user } = res.data;
    await secureStorage.setItem(STORAGE_KEYS.AUTH_TOKEN, token);
    await secureStorage.setItem(STORAGE_KEYS.USER_DATA, user);
    return { token, user };
  } catch (error) {
    return rejectWithValue(error.message || 'Registration failed.');
  }
});

export const fetchCurrentUser = createAsyncThunk('auth/fetchCurrentUser', async (_, { rejectWithValue }) => {
  try {
    const token = await secureStorage.getItem(STORAGE_KEYS.AUTH_TOKEN);
    if (!token) throw new Error('No saved token found');
    const res = await authApi.getMe();
    return { token, user: res.data.user };
  } catch (error) {
    await secureStorage.removeItem(STORAGE_KEYS.AUTH_TOKEN);
    return rejectWithValue(error.message);
  }
});

export const refreshUserProfile = createAsyncThunk('auth/refreshUserProfile', async (_, { rejectWithValue }) => {
  try {
    const res = await authApi.getMe();
    const user = res?.data?.user;
    if (user) {
      await secureStorage.setItem(STORAGE_KEYS.USER_DATA, user);
    }
    return { user };
  } catch (error) {
    return rejectWithValue(error.message || 'Failed to refresh profile');
  }
});

export const logoutUser = createAsyncThunk('auth/logoutUser', async () => {
  try {
    await authApi.logout();
  } catch (e) {
    // Continue local cleanup even if network fails
  }
  await secureStorage.removeItem(STORAGE_KEYS.AUTH_TOKEN);
  await secureStorage.removeItem(STORAGE_KEYS.USER_DATA);
});

export const simulateVerifyAccount = createAsyncThunk(
  'auth/simulateVerifyAccount',
  async ({ userId, status = 'VERIFIED' }, { rejectWithValue }) => {
    try {
      const res = await chatApi.updateVerification(userId, status);
      return res.data;
    } catch (error) {
      return rejectWithValue(error.message || 'Verification update failed');
    }
  }
);

const initialState = {
  user: null,
  token: null,
  isAuthenticated: false,
  isLoading: false,
  error: null
};

export const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    loginSuccess: (state, action) => {
      state.isLoading = false;
      state.isAuthenticated = true;
      state.user = action.payload.user;
      state.token = action.payload.token;
      state.error = null;
    },
    updateUser: (state, action) => {
      if (state.user) {
        state.user = { ...state.user, ...action.payload };
      }
    },
    updateUserLocality: (state, action) => {
      if (state.user) {
        state.user.locality = action.payload;
      }
    },
    clearAuthError: (state) => {
      state.error = null;
    },
    setVerificationFromKyc: (state, action) => {
      if (state.user) {
        const { verificationStatus, kycStatus, kycRejectionReason, fullName } = action.payload || {};
        if (verificationStatus) state.user.verificationStatus = verificationStatus;
        if (kycStatus) state.user.kycStatus = kycStatus;
        if (kycRejectionReason !== undefined) state.user.kycRejectionReason = kycRejectionReason;
        if (fullName) state.user.fullName = fullName;
        secureStorage.setItem(STORAGE_KEYS.USER_DATA, state.user).catch(() => {});
      }
    }
  },
  extraReducers: (builder) => {
    builder
      // Login
      .addCase(loginUser.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(loginUser.fulfilled, (state, action) => {
        state.isLoading = false;
        state.isAuthenticated = true;
        state.user = action.payload.user;
        state.token = action.payload.token;
        state.error = null;
      })
      .addCase(loginUser.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload;
      })
      // Register
      .addCase(registerUser.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(registerUser.fulfilled, (state, action) => {
        state.isLoading = false;
        state.isAuthenticated = true;
        state.user = action.payload.user;
        state.token = action.payload.token;
        state.error = null;
      })
      .addCase(registerUser.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload;
      })
      // Fetch me
      .addCase(fetchCurrentUser.fulfilled, (state, action) => {
        state.isAuthenticated = true;
        state.user = action.payload.user;
        state.token = action.payload.token;
      })
      .addCase(fetchCurrentUser.rejected, (state) => {
        state.isAuthenticated = false;
        state.user = null;
        state.token = null;
      })
      // Logout
      .addCase(logoutUser.fulfilled, (state) => {
        state.user = null;
        state.token = null;
        state.isAuthenticated = false;
        state.isLoading = false;
        state.error = null;
      })
      // Verification update
      .addCase(simulateVerifyAccount.fulfilled, (state, action) => {
        if (state.user && String(state.user._id) === String(action.payload.userId)) {
          state.user.verificationStatus = action.payload.verificationStatus;
          secureStorage.setItem(STORAGE_KEYS.USER_DATA, state.user).catch(() => {});
        }
      })
      // Safe silent profile refresh
      .addCase(refreshUserProfile.fulfilled, (state, action) => {
        if (action.payload?.user) {
          state.user = action.payload.user;
        }
      });
  }
});

export const {
  loginSuccess,
  updateUser,
  updateUserLocality,
  clearAuthError,
  setVerificationFromKyc
} = authSlice.actions;
export default authSlice.reducer;
