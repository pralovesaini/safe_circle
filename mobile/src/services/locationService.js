/**
 * Real-time GPS Location & Reverse Geocoding Service
 * Uses expo-location on iOS/Android, navigator.geolocation on Web,
 * with live IP-geolocation fallback only when browser/device GPS is unavailable.
 */

import { Platform } from 'react-native';
import * as Location from 'expo-location';

export const LOCATION_STATUS = {
  GRANTED: 'GRANTED',
  DENIED: 'DENIED',
  GPS_DISABLED: 'GPS_DISABLED',
  IP_FALLBACK: 'IP_FALLBACK',
  UNAVAILABLE: 'UNAVAILABLE'
};

export const locationService = {
  /**
   * Check & request foreground location permission cleanly across Native and Web.
   * Returns { granted: boolean, status: string, reason?: string }
   */
  requestPermission: async () => {
    if (Platform.OS === 'web') {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        return {
          granted: false,
          status: LOCATION_STATUS.UNAVAILABLE,
          reason: 'Browser geolocation API is not supported.'
        };
      }
      return { granted: true, status: LOCATION_STATUS.GRANTED };
    }

    try {
      const servicesEnabled = await Location.hasServicesEnabledAsync();
      if (!servicesEnabled) {
        return {
          granted: false,
          status: LOCATION_STATUS.GPS_DISABLED,
          reason: 'Device GPS / Location Services are turned off. Please enable Location in Settings.'
        };
      }

      const existing = await Location.getForegroundPermissionsAsync();
      if (existing.status === 'granted') {
        return { granted: true, status: LOCATION_STATUS.GRANTED };
      }

      const requested = await Location.requestForegroundPermissionsAsync();
      if (requested.status === 'granted') {
        return { granted: true, status: LOCATION_STATUS.GRANTED };
      }

      return {
        granted: false,
        status: LOCATION_STATUS.DENIED,
        reason: 'Location permission was denied. Allow location access in app settings to see your live GPS.'
      };
    } catch (err) {
      return {
        granted: false,
        status: LOCATION_STATUS.UNAVAILABLE,
        reason: err?.message || 'Unable to verify device location permissions.'
      };
    }
  },

  /**
   * Request real-life coordinates from device GPS, with automated live IP fallback on Web/HTTP.
   */
  getCurrentPosition: async ({ allowIpFallback = true } = {}) => {
    const perm = await locationService.requestPermission();

    // 1A. Native GPS via expo-location (8s timeout + cached last-known fallback so indoors works smoothly)
    if (Platform.OS !== 'web' && perm.granted) {
      try {
        let coords = null;
        try {
          const gpsPromise = Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced
          });
          const timeoutPromise = new Promise((_, reject) =>
            setTimeout(() => reject(new Error('GPS lookup timed out')), 8000)
          );
          const current = await Promise.race([gpsPromise, timeoutPromise]);
          coords = current?.coords;
        } catch (highAccErr) {
          const lastKnown = await Location.getLastKnownPositionAsync({
            maxAge: 600000,
            requiredAccuracy: 2000
          }).catch(() => null);
          coords = lastKnown?.coords;
        }

        if (coords && coords.latitude && coords.longitude) {
          const enriched = await locationService.reverseGeocode(
            coords.latitude,
            coords.longitude,
            Math.round(coords.accuracy || 15)
          );
          return {
            ...enriched,
            isRealGps: true,
            status: LOCATION_STATUS.GRANTED,
            source: 'DEVICE_GPS'
          };
        }
      } catch (nativeErr) {
        console.warn('[locationService] Native GPS error:', nativeErr?.message);
      }
    }

    // 1B. Web GPS via navigator.geolocation
    if (Platform.OS === 'web' && perm.granted) {
      try {
        const gpsCoords = await new Promise((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(
            (pos) => resolve(pos.coords),
            (err) => reject(err),
            { enableHighAccuracy: true, timeout: 7000, maximumAge: 10000 }
          );
        });

        if (gpsCoords && gpsCoords.latitude && gpsCoords.longitude) {
          const enriched = await locationService.reverseGeocode(
            gpsCoords.latitude,
            gpsCoords.longitude,
            Math.round(gpsCoords.accuracy || 20)
          );
          return {
            ...enriched,
            isRealGps: true,
            status: LOCATION_STATUS.GRANTED,
            source: 'BROWSER_GPS'
          };
        }
      } catch (webErr) {
        // Code 1 = PERMISSION_DENIED
        if (webErr?.code === 1 && !allowIpFallback) {
          const err = new Error('Browser location permission denied.');
          err.status = LOCATION_STATUS.DENIED;
          throw err;
        }
        console.log('[locationService] Browser GPS unavailable/blocked, trying live IP fallback:', webErr?.message);
      }
    }

    // If caller strictly requires hardware GPS and permission was explicitly denied/disabled
    if (!perm.granted && !allowIpFallback) {
      const err = new Error(perm.reason || 'Location access denied.');
      err.status = perm.status;
      throw err;
    }

    // 2. Automated Live Real-World IP Geolocation Fallback (useful on insecure HTTP LAN testing)
    if (allowIpFallback) {
      const ipLocation = await locationService.getLiveIpLocation();
      if (ipLocation) {
        return {
          ...ipLocation,
          status: perm.granted ? LOCATION_STATUS.IP_FALLBACK : perm.status,
          permissionWarning: perm.granted ? null : perm.reason
        };
      }
    }

    const err = new Error(perm.reason || 'Unable to acquire live location.');
    err.status = perm.status || LOCATION_STATUS.UNAVAILABLE;
    throw err;
  },

  /**
   * Watch live GPS movements cleanly across Native and Web.
   * Returns an unsubscribe function.
   */
  watchPosition: async (onUpdate, onError) => {
    const perm = await locationService.requestPermission();
    if (!perm.granted) {
      if (onError) onError({ status: perm.status, message: perm.reason });
      return () => {};
    }

    if (Platform.OS === 'web') {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        return () => {};
      }
      const watchId = navigator.geolocation.watchPosition(
        (pos) => {
          if (pos?.coords) {
            onUpdate({
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              accuracy: Math.round(pos.coords.accuracy || 20),
              source: 'BROWSER_GPS',
              timestamp: new Date().toISOString()
            });
          }
        },
        (err) => {
          if (onError) onError({ status: LOCATION_STATUS.DENIED, message: err?.message });
        },
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
      );
      return () => navigator.geolocation.clearWatch(watchId);
    }

    try {
      const subscription = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.Balanced,
          timeInterval: 8000,
          distanceInterval: 20
        },
        (loc) => {
          if (loc?.coords) {
            onUpdate({
              latitude: loc.coords.latitude,
              longitude: loc.coords.longitude,
              accuracy: Math.round(loc.coords.accuracy || 20),
              source: 'DEVICE_GPS',
              timestamp: new Date().toISOString()
            });
          }
        }
      );
      return () => subscription.remove();
    } catch (err) {
      if (onError) onError({ status: LOCATION_STATUS.UNAVAILABLE, message: err?.message });
      return () => {};
    }
  },

  /**
   * Live ISP IP-geolocation lookup with two independent providers
   */
  getLiveIpLocation: async () => {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);
      const ipRes = await fetch('https://ipwho.is/', { signal: controller.signal });
      clearTimeout(timeout);
      if (ipRes.ok) {
        const ipData = await ipRes.json();
        if (ipData && ipData.success !== false && ipData.latitude && ipData.longitude) {
          const areaName = [ipData.city, ipData.region].filter(Boolean).join(', ') || 'Local Area';
          return {
            latitude: parseFloat(ipData.latitude),
            longitude: parseFloat(ipData.longitude),
            accuracy: 1000,
            localityName: areaName,
            fullAddress: `${areaName}, ${ipData.country || ''} (Approximate Network Location)`.trim(),
            city: ipData.city || 'Local Area',
            isRealGps: false,
            source: 'LIVE_IP_GEOLOCATION',
            timestamp: new Date().toISOString()
          };
        }
      }
    } catch (e) {}

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);
      const res2 = await fetch('https://ipapi.co/json/', { signal: controller.signal });
      clearTimeout(timeout);
      if (res2.ok) {
        const d = await res2.json();
        if (d && d.latitude && d.longitude) {
          const areaName = [d.city, d.region].filter(Boolean).join(', ') || 'Local Area';
          return {
            latitude: parseFloat(d.latitude),
            longitude: parseFloat(d.longitude),
            accuracy: 1000,
            localityName: areaName,
            fullAddress: `${areaName}, ${d.country_name || ''} (Approximate Network Location)`.trim(),
            city: d.city || 'Local Area',
            isRealGps: false,
            source: 'LIVE_IP_GEOLOCATION',
            timestamp: new Date().toISOString()
          };
        }
      }
    } catch (e) {}

    return null;
  },

  /**
   * Reverse geocode coordinates to street / area name
   */
  reverseGeocode: async (latitude, longitude, accuracy = 15) => {
    // Try native reverse geocode first on iOS/Android (offline-friendly & fast)
    if (Platform.OS !== 'web') {
      try {
        const nativeResults = await Location.reverseGeocodeAsync({ latitude, longitude });
        if (nativeResults && nativeResults.length > 0) {
          const p = nativeResults[0];
          const area = p.subregion || p.district || p.street || p.name || p.city || 'Current Location';
          const city = p.city || p.region || 'Local Area';
          const full = [p.name, p.street, p.district || p.subregion, p.city, p.region, p.postalCode]
            .filter(Boolean)
            .join(', ');
          return {
            latitude,
            longitude,
            accuracy,
            localityName: area === city ? area : `${area}, ${city}`,
            fullAddress: full || `${area}, ${city}`,
            city,
            timestamp: new Date().toISOString()
          };
        }
      } catch (e) {
        // Fallback to Nominatim below
      }
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4000);
      const geoRes = await fetch(
        `https://nominatim.openstreetmap.org/reverse?lat=${latitude}&lon=${longitude}&format=json`,
        {
          headers: { 'User-Agent': 'SafeCircleMobileApp/1.0' },
          signal: controller.signal
        }
      );
      clearTimeout(timeout);
      if (geoRes.ok) {
        const geoData = await geoRes.json();
        const addr = geoData.address || {};
        const area =
          addr.suburb ||
          addr.neighbourhood ||
          addr.quarter ||
          addr.residential ||
          addr.city_district ||
          addr.village ||
          addr.town ||
          addr.city ||
          geoData.name ||
          'Current Location';

        const city = addr.city || addr.town || addr.county || addr.state || 'Local Area';

        return {
          latitude,
          longitude,
          accuracy,
          localityName: area === city ? area : `${area}, ${city}`,
          fullAddress: geoData.display_name || `${area}, ${city}`,
          city,
          timestamp: new Date().toISOString()
        };
      }
    } catch (e) {}

    return {
      latitude,
      longitude,
      accuracy,
      localityName: `${latitude.toFixed(4)}°, ${longitude.toFixed(4)}°`,
      fullAddress: `GPS (${latitude.toFixed(4)}, ${longitude.toFixed(4)})`,
      city: 'Local Area',
      timestamp: new Date().toISOString()
    };
  }
};

export default locationService;
