import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import localityApi from '../../services/localityApi';

export const fetchLocalities = createAsyncThunk('locality/fetchLocalities', async (_, { rejectWithValue }) => {
  try {
    const res = await localityApi.getAllLocalities();
    const list = res?.data?.localities || res?.localities || (Array.isArray(res?.data) ? res.data : []);
    return list;
  } catch (error) {
    return rejectWithValue(error.message || 'Failed to fetch localities.');
  }
});

const initialState = {
  currentLocality: null,
  selectedLocality: null,
  availableLocalities: [],
  liveGpsLocation: null, // { latitude, longitude, accuracy, localityName, fullAddress, source, status }
  isLoading: false,
  error: null
};

export const localitySlice = createSlice({
  name: 'locality',
  initialState,
  reducers: {
    setCurrentLocality: (state, action) => {
      // Only overwrite locality DB record if it looks like a real locality (not fake 'real_gps_loc')
      if (action.payload && action.payload._id && action.payload._id !== 'real_gps_loc') {
        state.currentLocality = action.payload;
        state.selectedLocality = action.payload;
      }
    },
    setSelectedLocality: (state, action) => {
      if (action.payload && action.payload._id && action.payload._id !== 'real_gps_loc') {
        state.currentLocality = action.payload;
        state.selectedLocality = action.payload;
      }
    },
    setLiveGpsLocation: (state, action) => {
      state.liveGpsLocation = action.payload;
    },
    clearLocalityError: (state) => {
      state.error = null;
    }
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchLocalities.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(fetchLocalities.fulfilled, (state, action) => {
        state.isLoading = false;
        if (Array.isArray(action.payload)) {
          state.availableLocalities = action.payload;
        }
      })
      .addCase(fetchLocalities.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload;
      });
  }
});

export const {
  setCurrentLocality,
  setSelectedLocality,
  setLiveGpsLocation,
  clearLocalityError
} = localitySlice.actions;
export default localitySlice.reducer;
