import apiClient from './api';

export const reportApi = {
  createReport: (reportData) => apiClient.post('/reports', reportData),
  getReports: (params) => apiClient.get('/reports', { params }),
  getReportById: (id) => apiClient.get(`/reports/${id}`)
};

export default reportApi;

