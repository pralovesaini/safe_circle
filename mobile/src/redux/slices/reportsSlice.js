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

export const verifyReportThunk = createAsyncThunk(
  'reports/verifyReport',
  async ({ reportId, notes = '' }, { rejectWithValue }) => {
    try {
      const res = await reportApi.verifyReport(reportId, notes);
      return res.data.report;
    } catch (error) {
      return rejectWithValue(error.message || 'Failed to verify report.');
    }
  }
);

const initialState = {
  reports: [],
  selectedReport: null,
  activeFilter: 'ALL',
  isLoading: false,
  isSubmitting: false,
  isVerifying: false,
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
    upsertReport: (state, action) => {
      const updated = action.payload;
      if (!updated?._id) return;
      const idx = state.reports.findIndex((r) => r._id === updated._id);
      if (idx >= 0) {
        state.reports[idx] = { ...state.reports[idx], ...updated };
      } else {
        state.reports.unshift(updated);
      }
      if (state.selectedReport?._id === updated._id) {
        state.selectedReport = { ...state.selectedReport, ...updated };
      }
    },
    clearReportError: (state) => {
      state.error = null;
    }
  },
  extraReducers: (builder) => {
    builder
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
      })
      .addCase(verifyReportThunk.pending, (state) => {
        state.isVerifying = true;
        state.error = null;
      })
      .addCase(verifyReportThunk.fulfilled, (state, action) => {
        state.isVerifying = false;
        const updated = action.payload;
        if (updated?._id) {
          const idx = state.reports.findIndex((r) => r._id === updated._id);
          if (idx >= 0) state.reports[idx] = updated;
          if (state.selectedReport?._id === updated._id) state.selectedReport = updated;
        }
      })
      .addCase(verifyReportThunk.rejected, (state, action) => {
        state.isVerifying = false;
        state.error = action.payload;
      });
  }
});

export const { setSelectedReport, setActiveFilter, upsertReport, clearReportError } = reportsSlice.actions;
export default reportsSlice.reducer;
