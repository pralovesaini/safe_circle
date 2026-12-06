import apiClient from './api';

export const chatApi = {
  // Locality Group Chat
  getGroupInfo: () => apiClient.get('/chat/groups'),
  getGroupMessages: (groupId, params) => apiClient.get(`/chat/groups/${groupId}/messages`, { params }),
  postMessage: (groupId, data) => apiClient.post(`/chat/groups/${groupId}/messages`, data),
  getLocalityMembers: (localityId) => apiClient.get(`/chat/locality/${localityId}/members`),

  // Moderation & Editing
  reportMessage: (messageId, reason) => apiClient.post(`/chat/messages/${messageId}/report`, { reason }),
  editDirectMessage: (messageId, text) => apiClient.patch(`/chat/messages/${messageId}/edit`, { text }),
  deleteMessage: (messageId, reason) => apiClient.delete(`/chat/messages/${messageId}`, { data: { reason } }),
  blockUser: (userId) => apiClient.post(`/users/block/${userId}`),
  unblockUser: (userId) => apiClient.delete(`/users/block/${userId}`),
  updateVerification: (userId, status) => apiClient.patch(`/users/${userId}/verification`, { status }),

  // Instagram-Style Chat Requests (Accept / Reject)
  getChatRequests: () => apiClient.get('/chat/requests'),
  sendChatRequest: (recipientId, introMessage = '') =>
    apiClient.post(`/chat/requests/${recipientId}`, { introMessage }),
  acceptChatRequest: (peerId) => apiClient.patch(`/chat/requests/${peerId}/accept`),
  rejectChatRequest: (peerId) => apiClient.patch(`/chat/requests/${peerId}/reject`),
  unfriendUser: (peerId) => apiClient.delete(`/chat/friends/${peerId}`),

  // 1-to-1 Direct Messaging
  getDirectConversations: () => apiClient.get('/chat/conversations'),
  getDirectMessages: (recipientId, params) => apiClient.get(`/chat/direct/${recipientId}`, { params }),
  sendDirectMessage: (recipientId, text, attachments = []) =>
    apiClient.post(`/chat/direct/${recipientId}`, { text, attachments }),
  markDirectMessagesRead: (recipientId) => apiClient.patch(`/chat/direct/${recipientId}/read`)
};

export default chatApi;
