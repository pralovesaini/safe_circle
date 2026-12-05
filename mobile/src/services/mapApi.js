import { apiClient } from './api';

export const mapApi = {
  /**
   * Fetch nearby emergency places (Police, Hospitals, Fire, Emergency)
   */
  getNearbyPlaces: async (params = {}) => {
    const res = await apiClient.get('/map/places', { params });
    const payload = res?.data || res;
    return payload?.data || payload || { places: [], count: 0 };
  },

  /**
   * Fetch verified police stations with distances and directions
   */
  getPoliceStations: async (params = {}) => {
    try {
      const res = await apiClient.get('/map/police-stations', { params });
      const payload = res?.data || res;
      return payload?.data || payload;
    } catch (err) {
      console.warn('[mapApi] getPoliceStations error:', err?.message || err);
      return { policeStations: [], count: 0 };
    }
  },

  /**
   * Fetch active SOS markers for map view
   */
  getActiveSosMarkers: async (locality) => {
    try {
      const params = locality && /^[0-9a-fA-F]{24}$/.test(String(locality)) ? { locality } : {};
      const res = await apiClient.get('/map/active-sos', { params });
      const payload = res?.data || res;
      const data = payload?.data || payload;
      return data?.markers || [];
    } catch (err) {
      return [];
    }
  },

  /**
   * Fetch nearby opted-in users within 500m radius
   */
  getNearbyUsers: async (latitude, longitude, radiusMeters = 500) => {
    try {
      const res = await apiClient.get('/map/nearby-users', {
        params: { latitude, longitude, radiusMeters }
      });
      const payload = res?.data || res;
      return payload?.data || payload || { users: [] };
    } catch (err) {
      return { users: [] };
    }
  },

  /**
   * Enable/refresh nearby live location sharing
   */
  shareLocation: async (latitude, longitude, durationMinutes = 15) => {
    const res = await apiClient.post('/location/share', {
      latitude,
      longitude,
      durationMinutes
    });
    const payload = res?.data || res;
    return payload?.data || payload;
  },

  /**
   * Revoke nearby location sharing immediately
   */
  revokeLocation: async () => {
    const res = await apiClient.patch('/location/revoke');
    const payload = res?.data || res;
    return payload?.data || payload;
  },

  /**
   * Check current user location sharing status
   */
  getSharingStatus: async () => {
    try {
      const res = await apiClient.get('/location/sharing-status');
      const payload = res?.data || res;
      return payload?.data || payload;
    } catch (err) {
      return { isEnabled: false };
    }
  }
};

export default mapApi;
