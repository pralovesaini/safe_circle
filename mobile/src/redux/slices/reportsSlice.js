import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import reportApi from '../../services/reportApi';

export const fetchReports = createAsyncThunk('reports/fetchReports', async (params = {}, { rejectWithValue }) => {
  try {
    const res = await reportApi.getReports(params);
    return res.data.reports;
  } catch (error) {
    return rejectWithValue(error.message || 'Failed to fetch incident reports.');
  }
});

export const submitReport = createAsyncThunk('reports/submitReport', async (reportData, { rejectWithValue }) => {
  try {
    const res = await reportApi.createReport(reportData);
    return res.data.report;
  } catch (error) {
    return rejectWithValue(error.message || 'Failed to submit incident report.');
  }
});

const initialState = {
  reports: [],
  selectedReport: null,
  activeFilter: 'ALL',
  isLoading: false,
  isSubmitting: false,
  error: null
};

export const reportsSlice = createSlice({
  name: 'reports',
  initialState,
  reducers: {
    setSelectedReport: (state, action) => {
      state.selectedReport = action.payload;
    },
    setActiveFilter: (state, action) => {
      state.activeFilter = action.payload;
    },
    clearReportError: (state) => {
      state.error = null;
    }
  },
  extraReducers: (builder) => {
    builder
      // Fetch
      .addCase(fetchReports.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(fetchReports.fulfilled, (state, action) => {
        state.isLoading = false;
        state.reports = action.payload;
      })
      .addCase(fetchReports.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload;
      })
      // Submit
      .addCase(submitReport.pending, (state) => {
        state.isSubmitting = true;
        state.error = null;
      })
      .addCase(submitReport.fulfilled, (state, action) => {
        state.isSubmitting = false;
        state.reports.unshift(action.payload);
      })
      .addCase(submitReport.rejected, (state, action) => {
        state.isSubmitting = false;
        state.error = action.payload;
      });
  }
});

export const { setSelectedReport, setActiveFilter, clearReportError } = reportsSlice.actions;
export default reportsSlice.reducer;
