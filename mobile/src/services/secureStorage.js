import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Cross-platform Secure Storage utility
 * Uses Expo SecureStore on iOS/Android; falls back gracefully on Web
 */

export const secureStorage = {
  async setItem(key, value) {
    try {
      const stringValue = typeof value === 'string' ? value : JSON.stringify(value);
      if (Platform.OS === 'web') {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(key, stringValue);
        }
      } else {
        await SecureStore.setItemAsync(key, stringValue);
      }
    } catch (err) {
      console.warn('SecureStore setItem failed:', err.message);
    }
  },

  async getItem(key) {
    try {
      if (Platform.OS === 'web') {
        if (typeof window !== 'undefined' && window.localStorage) {
          return window.localStorage.getItem(key);
        }
        return null;
      }
      return await SecureStore.getItemAsync(key);
    } catch (err) {
      console.warn('SecureStore getItem failed:', err.message);
      return null;
    }
  },

  async removeItem(key) {
    try {
      if (Platform.OS === 'web') {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.removeItem(key);
        }
      } else {
        await SecureStore.deleteItemAsync(key);
      }
    } catch (err) {
      console.warn('SecureStore removeItem failed:', err.message);
    }
  }
};

export default secureStorage;

