import axios from 'axios';

const DEFAULT_API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

export const normalizeAdminApiUrl = (raw) => {
  const s = String(raw || '').trim();
  if (!s) return DEFAULT_API_BASE_URL;
  if (s.startsWith('/')) return s.replace(/\/+$/, '') || '/api';
  const clean = s.replace(/\/+$/, '');
  return clean.endsWith('/api') || clean.endsWith('/api/v1') ? clean : `${clean}/api`;
};

export const getApiBaseUrl = () => {
  const saved = localStorage.getItem('safecircle_admin_api_url');
  return saved ? normalizeAdminApiUrl(saved) : DEFAULT_API_BASE_URL;
};

export const adminApi = axios.create({
  baseURL: getApiBaseUrl(),
  timeout: 65000,
  headers: {
    'Content-Type': 'application/json'
  }
});

export const setApiBaseUrl = (url) => {
  const normalized = normalizeAdminApiUrl(url);
  localStorage.setItem('safecircle_admin_api_url', normalized);
  adminApi.defaults.baseURL = normalized;
  return normalized;
};

// Interceptor to attach Bearer token
adminApi.interceptors.request.use((config) => {
  const token = localStorage.getItem('safecircle_admin_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export const api = {
  // Auth
  login: async (email, password) => {
    const res = await adminApi.post('/auth/login', { email, password });
    return res.data;
  },
  getMe: async () => {
    const res = await adminApi.get('/auth/me');
    return res.data;
  },

  // Overview
  getOverview: async () => {
    const res = await adminApi.get('/admin/overview');
    return res.data?.data;
  },

  // Users & Verification
  getUsers: async (params) => {
    const res = await adminApi.get('/admin/users', { params });
    return res.data?.data;
  },
  verifyUser: async (id, verificationStatus, notes = '') => {
    const res = await adminApi.patch(`/admin/users/${id}/verify`, { verificationStatus, notes });
    return res.data;
  },
  restrictUser: async (id, durationMinutes, reason) => {
    const res = await adminApi.patch(`/admin/users/${id}/restrict`, { durationMinutes, reason });
    return res.data;
  },

  // Chat Moderation
  getReportedMessages: async (params) => {
    const res = await adminApi.get('/admin/chat/reported-messages', { params });
    return res.data?.data;
  },
  deleteChatMessage: async (id, reason) => {
    const res = await adminApi.delete(`/admin/chat/messages/${id}`, { data: { reason } });
    return res.data;
  },

  // SOS & Emergency Conversations
  getSosAlerts: async (params) => {
    const res = await adminApi.get('/admin/sos', { params });
    return res.data?.data;
  },
  getSosConversation: async (id) => {
    const res = await adminApi.get(`/admin/sos/${id}/conversation`);
    return res.data?.data;
  },
  respondToSos: async (id, notes = 'Police / Moderator unit acknowledged and dispatched') => {
    const res = await adminApi.post(`/sos/${id}/respond`, { notes });
    return res.data;
  },
  sendSosMessage: async (id, message) => {
    const res = await adminApi.post(`/sos/${id}/messages`, { message });
    return res.data;
  },
  closeSosAlert: async (id, notes = 'Resolved by Police / Moderator Console') => {
    const res = await adminApi.patch(`/sos/${id}/close`, { notes });
    return res.data;
  },

  // Police Stations
  getPoliceStations: async () => {
    const res = await adminApi.get('/admin/police-stations');
    return res.data?.data;
  },
  flagPoliceStation: async (id, isFlaggedOutdated, flagReason) => {
    const res = await adminApi.patch(`/admin/police-stations/${id}`, { isFlaggedOutdated, flagReason });
    return res.data;
  },
  createPoliceStation: async (data) => {
    const res = await adminApi.post('/admin/police-stations', data);
    return res.data;
  },

  // Audit Logs
  getAuditLogs: async (params) => {
    const res = await adminApi.get('/admin/audit-logs', { params });
    return res.data?.data;
  },

  // AI Evaluation
  getAiEvaluation: async () => {
    const res = await adminApi.get('/admin/ai/evaluation');
    return res.data?.data;
  },

  // Localities
  getLocalities: async () => {
    const res = await adminApi.get('/localities');
    return res.data?.data;
  },

  // Reports & Clusters
  getReports: async (params) => {
    const res = await adminApi.get('/admin/reports', { params });
    return res.data?.data;
  },
  updateReportStatus: async (id, reportStatus, actionTaken = '', notes = '') => {
    const res = await adminApi.patch(`/admin/reports/${id}/status`, {
      reportStatus,
      actionTaken,
      notes
    });
    return res.data;
  },
  getClusters: async (params) => {
    const res = await adminApi.get('/clusters', { params });
    return res.data?.data;
  },
  reviewCluster: async (clusterId, reportId, action, notes) => {
    const res = await adminApi.post(`/clusters/${clusterId}/review`, { reportId, action, notes });
    return res.data;
  },
  updateClusterStatus: async (clusterId, status, moderatorNotes = '') => {
    const res = await adminApi.patch(`/clusters/${clusterId}/status`, { status, moderatorNotes });
    return res.data;
  },
  getClusterStats: async () => {
    const res = await adminApi.get('/clusters/stats');
    return res.data?.data;
  },

  // Notices / Safety Bulletins
  getNotices: async (params) => {
    const res = await adminApi.get('/notices', { params });
    return res.data?.data;
  },
  createNotice: async (data) => {
    const res = await adminApi.post('/notices', data);
    return res.data;
  }
};

export default api;
