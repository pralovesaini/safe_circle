import apiClient from './api';
import secureStorage from './secureStorage';
import { STORAGE_KEYS } from '../constants';

export const authApi = {
  register: (payload) => apiClient.post('/auth/register', payload),
  login: (credentials) => apiClient.post('/auth/login', credentials),
  getMe: () => apiClient.get('/auth/me'),
  logout: () => apiClient.post('/auth/logout'),
  getKycChallenge: () => apiClient.get('/users/kyc/challenge'),
  getKycStatus: () => apiClient.get('/users/kyc/status'),
  submitVideoKyc: async (formData) => {
    const token = await secureStorage.getItem(STORAGE_KEYS.AUTH_TOKEN);
    const baseUrl = String(apiClient.defaults.baseURL || '').replace(/\/+$/, '');
    const response = await fetch(`${baseUrl}/users/kyc`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload?.success === false) {
      const err = new Error(payload?.message || `KYC upload failed (${response.status})`);
      err.status = response.status;
      throw err;
    }
    return payload;
  }
};

export default authApi;
