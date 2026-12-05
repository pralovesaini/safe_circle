import axios from 'axios';
import { API_BASE_URL, BACKEND_SERVER_URL, STORAGE_KEYS } from '../constants';
import secureStorage from './secureStorage';

let runtimeServerUrl = BACKEND_SERVER_URL;

export const normalizeServerUrl = (rawInput) => {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return BACKEND_SERVER_URL;

  let withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  withProtocol = withProtocol.replace(/\/+$/, '').replace(/\/api$/i, '');

  // If user typed just an IP/hostname without port and uses http://, default to port 8000
  const hostPortPart = withProtocol.replace(/^https?:\/\//i, '').split('/')[0];
  if (/^http:\/\//i.test(withProtocol) && !hostPortPart.includes(':')) {
    withProtocol = withProtocol.replace(hostPortPart, `${hostPortPart}:8000`);
  }
  return withProtocol;
};

export const getCurrentServerUrl = () => runtimeServerUrl;

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 65000,
  headers: {
    'Content-Type': 'application/json'
  }
});

export const loadSavedServerUrl = async () => {
  try {
    const saved = await secureStorage.getItem(STORAGE_KEYS.SERVER_URL);
    if (saved && typeof saved === 'string') {
      const normalized = normalizeServerUrl(saved);
      runtimeServerUrl = normalized;
      apiClient.defaults.baseURL = `${normalized}/api`;
      return normalized;
    }
  } catch (e) {
    // Fallback to default BACKEND_SERVER_URL
  }
  return runtimeServerUrl;
};

export const testServerHealth = async (candidateUrl) => {
  const normalized = normalizeServerUrl(candidateUrl);
  const res = await axios.get(`${normalized}/api/v1/health`, { timeout: 65000 });
  return { serverUrl: normalized, data: res.data };
};

export const updateServerUrl = async (newUrl) => {
  const normalized = normalizeServerUrl(newUrl);
  runtimeServerUrl = normalized;
  apiClient.defaults.baseURL = `${normalized}/api`;
  await secureStorage.setItem(STORAGE_KEYS.SERVER_URL, normalized);
  return normalized;
};

export const resetServerUrl = async () => {
  runtimeServerUrl = BACKEND_SERVER_URL;
  apiClient.defaults.baseURL = API_BASE_URL;
  await secureStorage.removeItem(STORAGE_KEYS.SERVER_URL);
  return BACKEND_SERVER_URL;
};

// Listener callbacks for auth expiration
let onUnauthorizedCallback = null;
export const setOnUnauthorizedCallback = (callback) => {
  onUnauthorizedCallback = callback;
};

// Request interceptor: Attach JWT token from secure storage
apiClient.interceptors.request.use(
  async (config) => {
    try {
      const token = await secureStorage.getItem(STORAGE_KEYS.AUTH_TOKEN);
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    } catch (e) {
      // Non-blocking storage read error
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor: Extract clean payload & handle expired tokens
apiClient.interceptors.response.use(
  (response) => response.data,
  async (error) => {
    const status = error.response?.status;
    let message = error.response?.data?.message || error.message || 'Network request failed';

    if (!error.response && /network/i.test(message)) {
      message = `Cannot reach server (${runtimeServerUrl}). Ensure your phone & Mac share the same Wi-Fi, or tap Server Settings below to update the IP.`;
    }

    // Handle token expiration / invalid token
    if (status === 401) {
      await secureStorage.removeItem(STORAGE_KEYS.AUTH_TOKEN);
      await secureStorage.removeItem(STORAGE_KEYS.USER_DATA);
      if (onUnauthorizedCallback) {
        onUnauthorizedCallback();
      }
    }

    const errorPayload = {
      message,
      errors: error.response?.data?.errors || [],
      status
    };
    return Promise.reject(errorPayload);
  }
);

export default apiClient;
