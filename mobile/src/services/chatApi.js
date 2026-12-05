import apiClient from './api';

export const chatApi = {
  // Locality Group Chat
  getGroupInfo: () => apiClient.get('/chat/groups'),
  getGroupMessages: (groupId, params) => apiClient.get(`/chat/groups/${groupId}/messages`, { params }),
  postMessage: (groupId, data) => apiClient.post(`/chat/groups/${groupId}/messages`, data),
  getLocalityMembers: (localityId) => apiClient.get(`/chat/locality/${localityId}/members`),

  // Moderation
  reportMessage: (messageId, reason) => apiClient.post(`/chat/messages/${messageId}/report`, { reason }),
  deleteMessage: (messageId, reason) => apiClient.delete(`/chat/messages/${messageId}`, { data: { reason } }),
  blockUser: (userId) => apiClient.post(`/users/block/${userId}`),
  unblockUser: (userId) => apiClient.delete(`/users/block/${userId}`),
  updateVerification: (userId, status) => apiClient.patch(`/users/${userId}/verification`, { status }),

  // 1-to-1 Direct Messaging
  getDirectConversations: () => apiClient.get('/chat/conversations'),
  getDirectMessages: (recipientId, params) => apiClient.get(`/chat/direct/${recipientId}`, { params }),
  sendDirectMessage: (recipientId, text, attachments = []) => apiClient.post(`/chat/direct/${recipientId}`, { text, attachments }),
  markDirectMessagesRead: (recipientId) => apiClient.patch(`/chat/direct/${recipientId}/read`)
};

export default chatApi;

