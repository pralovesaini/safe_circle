/**
 * SafeCircle Mobile - Application Constants
 * Privacy-first, Hyperlocal Community Safety Platform
 */

import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';

/**
 * Intelligent Backend Host Resolver:
 * - On Web: Uses window.location.hostname:8000
 * - On iOS Simulator (!Device.isDevice): Uses http://localhost:8000 (avoids LAN proxy blocks)
 * - On Android Emulator (!Device.isDevice): Uses http://10.0.2.2:8000
 * - On Physical Device via Expo Go: Uses Expo Host LAN IP (e.g., 192.168.x.x:8000)
 */
const getBackendHost = () => {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location) {
    const host = window.location.hostname || 'localhost';
    return `http://${host}:8000`;
  }
  if (process.env.EXPO_PUBLIC_API_URL && /^https:\/\//i.test(process.env.EXPO_PUBLIC_API_URL)) {
    return process.env.EXPO_PUBLIC_API_URL.replace(/\/+$/, '');
  }
  if (!Device.isDevice) {
    if (Platform.OS === 'android') {
      return 'http://10.0.2.2:8000';
    }
    return 'http://localhost:8000';
  }
  const debuggerHost = Constants.expoConfig?.hostUri;
  if (debuggerHost) {
    const lanIp = debuggerHost.split(':')[0];
    return `http://${lanIp}:8000`;
  }
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL;
  }
  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:8000';
  }
  return 'http://localhost:8000';
};

export const BACKEND_SERVER_URL = getBackendHost();
export const API_BASE_URL = `${BACKEND_SERVER_URL}/api`;
export const SOCKET_SERVER_URL = BACKEND_SERVER_URL;

export const STORAGE_KEYS = {
  AUTH_TOKEN: 'safecircle_auth_token',
  USER_DATA: 'safecircle_user_data',
  LOCALITY_DATA: 'safecircle_locality_data',
  THEME_PREFERENCE: 'safecircle_theme_mode_v2',
  COORDINATE_FUZZING: 'safecircle_coord_fuzzing',
  SERVER_URL: 'safecircle_server_url'
};

export const EMERGENCY_NUMBERS = {
  NATIONAL_EMERGENCY: '112',
  POLICE: '100',
  WOMEN_HELPLINE: '1091',
  AMBULANCE: '108',
  CHILD_HELPLINE: '1098'
};

export const REPORT_CATEGORIES = [
  { id: 'SUSPICIOUS_ACTIVITY', label: 'Suspicious Activity', icon: 'eye' },
  { id: 'HARASSMENT', label: 'Harassment', icon: 'alert-circle' },
  { id: 'THEFT', label: 'Theft / Burglary', icon: 'shield-alert' },
  { id: 'INFRASTRUCTURE', label: 'Broken Lighting / Hazard', icon: 'tool' },
  { id: 'ACCIDENT', label: 'Road Accident', icon: 'car' },
  { id: 'OTHER', label: 'Other Safety Concern', icon: 'help-circle' }
];

export const SEVERITY_LEVELS = {
  LOW: { label: 'Low', color: '#00796B' },
  MEDIUM: { label: 'Medium', color: '#D97706' },
  HIGH: { label: 'High', color: '#DC2626' },
  CRITICAL: { label: 'Critical', color: '#991B1B' }
};

export const REPORT_STATUS = {
  REPORTED: 'REPORTED',
  COMMUNITY_VERIFIED: 'COMMUNITY_VERIFIED',
  INVESTIGATING: 'INVESTIGATING',
  RESOLVED: 'RESOLVED',
  DISMISSED: 'DISMISSED'
};

