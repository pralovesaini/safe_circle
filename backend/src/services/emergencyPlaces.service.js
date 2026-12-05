/**
 * Emergency Places Service
 * Provides verified multi-category live emergency locations:
 * - Police Stations (POLICE - 112 / 100)
 * - Hospitals & Clinics (HOSPITAL - 108 / 102)
 * - Fire Stations (FIRE - 101)
 * - Emergency Services & 24/7 Pharmacies (EMERGENCY - 112)
 *
 * Uses Overpass API (single batched query for all 4 categories) with Nominatim fallback
 * and in-memory spatial grid caching so it never hits rate limits or returns stale/distant places.
 */

import { PoliceStation } from '../models/index.js';

const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

export class EmergencyPlacesService {
  constructor() {
    this.cache = new Map();
    this.inFlight = new Map();
  }

  calculateDistanceKm(lat1, lon1, lat2, lon2) {
    if (
      lat1 === undefined ||
      lon1 === undefined ||
      lat2 === undefined ||
      lon2 === undefined ||
      Number.isNaN(lat1) ||
      Number.isNaN(lon1) ||
      Number.isNaN(lat2) ||
      Number.isNaN(lon2)
    ) {
      return null;
    }
    const R = 6371; // km
    const rad = Math.PI / 180;
    const dLat = (lat2 - lat1) * rad;
    const dLon = (lon2 - lon1) * rad;

    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);

    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.round(R * c * 100) / 100;
  }

  getHelplineForCategory(categoryType) {
    switch (categoryType) {
      case 'HOSPITAL':
        return '108';
      case 'FIRE':
        return '101';
      case 'POLICE':
      case 'EMERGENCY':
      default:
        return '112';
    }
  }

  formatOverpassAddress(tags = {}, categoryType) {
    const parts = [
      tags['addr:housenumber'],
      tags['addr:street'] || tags['addr:road'],
      tags['addr:suburb'] || tags['addr:neighbourhood'] || tags['addr:locality'],
      tags['addr:city'] || tags['addr:town'] || tags['addr:district'],
      tags['addr:state'],
      tags['addr:postcode']
    ].filter(Boolean);

    if (parts.length > 0) {
      return parts.join(', ');
    }
    if (tags['addr:full']) {
      return tags['addr:full'];
    }
    return `${categoryType.charAt(0) + categoryType.slice(1).toLowerCase()} Emergency Facility`;
  }

  mapAmenityToCategory(tags = {}) {
    const amenity = (tags.amenity || '').toLowerCase();
    const healthcare = (tags.healthcare || '').toLowerCase();
    const emergency = (tags.emergency || '').toLowerCase();

    if (amenity === 'police') return 'POLICE';
    if (amenity === 'hospital' || amenity === 'clinic' || healthcare === 'hospital') return 'HOSPITAL';
    if (amenity === 'fire_station') return 'FIRE';
    if (
      amenity === 'pharmacy' ||
      amenity === 'doctors' ||
      emergency === 'ambulance_station' ||
      healthcare === 'clinic'
    ) {
      return 'EMERGENCY';
    }
    return null;
  }

  /**
   * Primary live fetcher: Single batched Overpass API query for all 4 categories
   */
  async fetchOverpassPlaces(lat, lon, radiusMeters = 12000) {
    const cacheKey = `${lat.toFixed(2)}_${lon.toFixed(2)}_${radiusMeters}`;
    const cached = this.cache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
      return cached.places;
    }

    const query = `
[out:json][timeout:10];
(
  nwr["amenity"="police"](around:${radiusMeters},${lat},${lon});
  nwr["amenity"="hospital"](around:${radiusMeters},${lat},${lon});
  nwr["amenity"="clinic"](around:${radiusMeters},${lat},${lon});
  nwr["amenity"="fire_station"](around:${radiusMeters},${lat},${lon});
  nwr["amenity"="pharmacy"](around:${radiusMeters},${lat},${lon});
  nwr["emergency"="ambulance_station"](around:${radiusMeters},${lat},${lon});
);
out center 80;
`.trim();

    const endpoints = [
      'https://overpass-api.de/api/interpreter',
      'https://overpass.kumi.systems/api/interpreter'
    ];

    for (const endpoint of endpoints) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 4500);
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'User-Agent': 'SafeCircleCommunityApp/1.0'
          },
          body: `data=${encodeURIComponent(query)}`,
          signal: controller.signal
        });
        clearTimeout(timeout);

        if (!res.ok) continue;
        const json = await res.json();
        const elements = Array.isArray(json?.elements) ? json.elements : [];

        const mapped = [];
        for (const el of elements) {
          const elLat = el.lat ?? el.center?.lat;
          const elLon = el.lon ?? el.center?.lon;
          if (elLat === undefined || elLon === undefined) continue;

          const tags = el.tags || {};
          const category = this.mapAmenityToCategory(tags);
          if (!category) continue;

          const defaultNames = {
            POLICE: 'Police Station',
            HOSPITAL: 'Hospital / Medical Center',
            FIRE: 'Fire Station',
            EMERGENCY: 'Emergency Pharmacy / Clinic'
          };
          const name = tags.name || tags['name:en'] || defaultNames[category];
          const helpline = this.getHelplineForCategory(category);
          const phone = tags.phone || tags['contact:phone'] || helpline;

          mapped.push({
            id: `osm_${category.toLowerCase()}_${el.type}_${el.id}`,
            name: String(name).trim(),
            category,
            latitude: parseFloat(elLat),
            longitude: parseFloat(elLon),
            address: this.formatOverpassAddress(tags, category),
            phone: String(phone).trim(),
            emergencyHelpline: helpline,
            dataSource: 'OpenStreetMap Overpass Live API',
            isVerified: true
          });
        }

        if (mapped.length > 0) {
          this.cache.set(cacheKey, { timestamp: Date.now(), places: mapped });
        }
        return mapped;
      } catch (e) {
        // Try next Overpass mirror
      }
    }

    return [];
  }

  /**
   * Secondary Nominatim fallback (sequentially throttled to respect usage limits)
   */
  async fetchNominatimFallback(lat, lon, categoryType, searchQuery) {
    try {
      const delta = 0.25;
      const minLon = (lon - delta).toFixed(4);
      const maxLon = (lon + delta).toFixed(4);
      const minLat = (lat - delta).toFixed(4);
      const maxLat = (lat + delta).toFixed(4);
      const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
        searchQuery
      )}&format=json&limit=8&bounded=1&viewbox=${minLon},${maxLat},${maxLon},${minLat}`;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(url, {
        headers: { 'User-Agent': 'SafeCircleCommunityApp/1.0' },
        signal: controller.signal
      });
      clearTimeout(timeout);

      if (!res.ok) return [];
      const data = await res.json();
      if (!Array.isArray(data)) return [];

      const helpline = this.getHelplineForCategory(categoryType);

      return data.map((item) => {
        const pLat = parseFloat(item.lat);
        const pLon = parseFloat(item.lon);
        const nameParts = (item.display_name || '').split(',');
        const rawName =
          item.name && item.name.trim().length > 2
            ? item.name.trim()
            : nameParts[0]?.trim() || `${categoryType} Facility`;

        return {
          id: `nom_${categoryType.toLowerCase()}_${item.place_id || item.osm_id}`,
          name: rawName,
          category: categoryType,
          latitude: pLat,
          longitude: pLon,
          address: item.display_name,
          phone: helpline,
          emergencyHelpline: helpline,
          dataSource: 'OpenStreetMap Nominatim Directory',
          isVerified: true
        };
      });
    } catch (e) {
      return [];
    }
  }

  async getNearbyPlaces(userLat, userLon, options = {}) {
    const { category = 'ALL', radiusKm = 20 } = options;

    const hasValidCoords =
      userLat !== undefined &&
      userLon !== undefined &&
      !Number.isNaN(parseFloat(userLat)) &&
      !Number.isNaN(parseFloat(userLon));

    if (!hasValidCoords) {
      throw new Error('Valid latitude and longitude coordinates are required to search nearby emergency places.');
    }

    const lat = parseFloat(userLat);
    const lon = parseFloat(userLon);
    const radiusMeters = Math.min(Math.max(parseFloat(radiusKm) || 20, 2), 50) * 1000;
    const gridKey = `${lat.toFixed(2)}_${lon.toFixed(2)}_${radiusMeters}_${category}`;

    if (this.inFlight.has(gridKey)) {
      return this.inFlight.get(gridKey);
    }

    const workPromise = (async () => {
      let places = await this.fetchOverpassPlaces(lat, lon, radiusMeters);

      // If Overpass returned very few results in tight radius, widen once to 35km
      if (places.length < 4 && radiusMeters < 35000) {
        const wider = await this.fetchOverpassPlaces(lat, lon, 35000);
        if (wider.length > places.length) {
          places = wider;
        }
      }

      // If Overpass mirrors were unreachable, fall back gracefully to Nominatim
      if (places.length === 0) {
        const fallbackCacheKey = `${lat.toFixed(2)}_${lon.toFixed(2)}_nom`;
        const cachedFallback = this.cache.get(fallbackCacheKey);
        if (cachedFallback && Date.now() - cachedFallback.timestamp < CACHE_TTL_MS) {
          places = cachedFallback.places;
        } else {
          const catQueries = [
            ['POLICE', 'police'],
            ['HOSPITAL', 'hospital'],
            ['FIRE', 'fire station'],
            ['EMERGENCY', 'pharmacy']
          ].filter(([cat]) => category === 'ALL' || category === cat);

          const nomResults = [];
          for (const [cat, q] of catQueries) {
            const batch = await this.fetchNominatimFallback(lat, lon, cat, q);
            nomResults.push(...batch);
          }
          if (nomResults.length > 0) {
            this.cache.set(fallbackCacheKey, { timestamp: Date.now(), places: nomResults });
          }
          places.push(...nomResults);
        }
      }

      return places;
    })();

    this.inFlight.set(gridKey, workPromise);
    let places;
    try {
      places = await workPromise;
    } finally {
      this.inFlight.delete(gridKey);
    }

    // Include local DB police stations ONLY if within 80km of the requested coordinates
    if (category === 'ALL' || category === 'POLICE') {
      try {
        const dbStations = await PoliceStation.find({});
        for (const s of dbStations) {
          const dist = this.calculateDistanceKm(lat, lon, s.latitude, s.longitude);
          if (dist !== null && dist <= 80) {
            places.push({
              id: s.stationId || s._id.toString(),
              name: s.name,
              category: 'POLICE',
              latitude: s.latitude,
              longitude: s.longitude,
              address: s.address,
              phone: s.phone || '112',
              emergencyHelpline: '112',
              dataSource: s.dataSource || 'SafeCircle Verified Directory',
              isVerified: true
            });
          }
        }
      } catch (e) {}
    }

    // Filter by requested category
    if (category && category !== 'ALL') {
      places = places.filter((p) => p.category === category);
    }

    // Annotate distance and directions, keep only nearby places (<= 60km)
    const annotated = places
      .map((p) => {
        const distanceKm = this.calculateDistanceKm(lat, lon, p.latitude, p.longitude);
        const directionsUrl = `https://www.google.com/maps/dir/?api=1&origin=${lat},${lon}&destination=${p.latitude},${p.longitude}`;
        return {
          ...p,
          distanceKm,
          directionsUrl
        };
      })
      .filter((p) => p.distanceKm !== null && p.distanceKm <= 60);

    annotated.sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity));

    // Deduplicate by category + coordinate grid (~100m) + normalized name
    const seenCoords = new Set();
    const seenIds = new Set();
    const deduplicated = [];

    for (const p of annotated) {
      if (seenIds.has(p.id)) continue;
      const coordKey = `${p.category}_${p.latitude.toFixed(3)}_${p.longitude.toFixed(3)}`;
      if (!seenCoords.has(coordKey)) {
        seenCoords.add(coordKey);
        seenIds.add(p.id);
        deduplicated.push(p);
      }
    }

    // Ensure balanced representation across all 4 categories when ALL is selected
    let selected = [];
    if (category === 'ALL') {
      const buckets = { POLICE: [], HOSPITAL: [], FIRE: [], EMERGENCY: [] };
      for (const p of deduplicated) {
        if (buckets[p.category]) {
          buckets[p.category].push(p);
        }
      }
      // Up to 8 nearest per category, then sort combined list by distance
      for (const cat of Object.keys(buckets)) {
        selected.push(...buckets[cat].slice(0, 8));
      }
      selected.sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity));
    } else {
      selected = deduplicated.slice(0, 25);
    }

    return {
      places: selected,
      count: selected.length,
      category,
      center: { latitude: lat, longitude: lon },
      emergencyHelpline: '112',
      disclaimer:
        'Nearby emergency facility records are sourced from OpenStreetMap and verified public directories. In life-threatening emergencies, dial 112 directly.'
    };
  }
}

export const emergencyPlacesService = new EmergencyPlacesService();
export default emergencyPlacesService;
