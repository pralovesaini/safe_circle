import { apiClient } from './api';

export const sosApi = {
  /**
   * Trigger immediate SOS emergency alert
   */
  createSosAlert: async (data = {}) => {
    const res = await apiClient.post('/sos', data);
    return res.data;
  },

  /**
   * Get active emergency alerts for user's locality
   */
  getActiveSosAlerts: async () => {
    const res = await apiClient.get('/sos/active');
    return res.data?.alerts || [];
  },

  /**
   * Get details of a single SOS alert
   */
  getSosById: async (id) => {
    const res = await apiClient.get(`/sos/${id}`);
    return res.data?.alert;
  },

  /**
   * Acknowledge and volunteer as responder
   */
  respondToSos: async (id, data = {}) => {
    const res = await apiClient.post(`/sos/${id}/respond`, data);
    return res.data?.alert;
  },

  /**
   * Fetch dedicated SOS conversation history
   */
  getSosConversation: async (id) => {
    const res = await apiClient.get(`/sos/${id}/conversation`);
    return res.data;
  },

  /**
   * Post a message in the dedicated SOS conversation
   */
  postSosMessage: async (id, text) => {
    const res = await apiClient.post(`/sos/${id}/messages`, { text });
    return res.data?.message;
  },

  /**
   * Close and resolve an SOS alert
   */
  closeSos: async (id, notes = '') => {
    const res = await apiClient.patch(`/sos/${id}/close`, { notes });
    return res.data?.alert;
  },

  /**
   * Cancel an accidental SOS alert
   */
  cancelSos: async (id, reason = 'Accidental activation') => {
    const res = await apiClient.post(`/sos/${id}/cancel`, { reason });
    return res.data?.alert;
  }
};

export default sosApi;

