import { createSlice } from '@reduxjs/toolkit';

const initialState = {
  profile: null,
  trustedContacts: [],
  isLoading: false,
  error: null
};

export const profileSlice = createSlice({
  name: 'profile',
  initialState,
  reducers: {
    setProfile: (state, action) => {
      state.profile = action.payload;
    },
    setTrustedContacts: (state, action) => {
      state.trustedContacts = action.payload;
    },
    addTrustedContact: (state, action) => {
      state.trustedContacts.push(action.payload);
    },
    removeTrustedContact: (state, action) => {
      state.trustedContacts = state.trustedContacts.filter((c) => c._id !== action.payload);
    },
    setLoading: (state, action) => {
      state.isLoading = action.payload;
    },
    setError: (state, action) => {
      state.error = action.payload;
    }
  }
});

export const {
  setProfile,
  setTrustedContacts,
  addTrustedContact,
  removeTrustedContact,
  setLoading,
  setError
} = profileSlice.actions;

export default profileSlice.reducer;

