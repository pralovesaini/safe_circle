import apiClient from './api';

export const reportApi = {
  createReport: (reportData) => apiClient.post('/reports', reportData),
  getReports: (params) => apiClient.get('/reports', { params }),
  getReportById: (id) => apiClient.get(`/reports/${id}`),
  verifyReport: (id, notes = '') => apiClient.post(`/reports/${id}/verify`, { notes })
};

export default reportApi;
