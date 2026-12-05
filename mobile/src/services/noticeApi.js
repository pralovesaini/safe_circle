import apiClient from './api';

export const noticeApi = {
  getNotices: (params) => apiClient.get('/notices', { params }),
  createNotice: (noticeData) => apiClient.post('/notices', noticeData)
};

export default noticeApi;

