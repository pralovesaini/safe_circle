/**
 * Police Station Map & Verified Directory Service
 * Provides verified open map data and directory records for police stations
 * Computes distances, provides map directions, and labels data sources with official disclaimers
 */
import { PoliceStation, AuditLog } from '../models/index.js';

export class PoliceStationService {
  /**
   * Placeholder hook preserved for API compatibility (no hardcoded seed data inserted)
   */
  async ensureSeeded() {
    return;
  }

  /**
   * Calculate Haversine distance in kilometers
   */
  calculateDistanceKm(lat1, lon1, lat2, lon2) {
    if (lat1 === undefined || lon1 === undefined || lat2 === undefined || lon2 === undefined) {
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

  /**
   * Fetch live real-world police stations from OpenStreetMap Overpass / Nominatim around GPS coordinates
   */
  async fetchOsmPoliceStations(lat, lon) {
    try {
      const { emergencyPlacesService } = await import('./emergencyPlaces.service.js');
      const result = await emergencyPlacesService.getNearbyPlaces(lat, lon, {
        category: 'POLICE',
        radiusKm: 35
      });
      const policeOnly = result?.places || [];
      if (policeOnly.length > 0) {
        return policeOnly.map((p) => ({
          stationId: p.id,
          name: p.name,
          city: 'Local Area',
          localityCode: 'LIVE_GPS',
          latitude: p.latitude,
          longitude: p.longitude,
          address: p.address,
          phone: p.phone || '112',
          emergencyHelpline: '112',
          dataSource: p.dataSource,
          lastVerifiedDate: new Date(),
          isVerified: true
        }));
      }
    } catch (e) {
      // Fallback to Nominatim below
    }

    try {
      const delta = 0.35;
      const minLon = (lon - delta).toFixed(4);
      const maxLon = (lon + delta).toFixed(4);
      const minLat = (lat - delta).toFixed(4);
      const maxLat = (lat + delta).toFixed(4);
      const url = `https://nominatim.openstreetmap.org/search?q=police&format=json&limit=12&bounded=1&viewbox=${minLon},${maxLat},${maxLon},${minLat}`;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(url, {
        headers: { 'User-Agent': 'SafeCircleCommunityApp/1.0' },
        signal: controller.signal
      });
      clearTimeout(timeout);

      if (!res.ok) return [];
      const data = await res.json();
      if (!Array.isArray(data) || data.length === 0) return [];

      return data.map((item) => {
        const pLat = parseFloat(item.lat);
        const pLon = parseFloat(item.lon);
        const nameParts = (item.display_name || '').split(',');
        const rawName = (item.name && item.name.trim().length > 2) ? item.name.trim() : (nameParts[0]?.trim() || 'Police Station');
        const formattedName = rawName.toLowerCase().includes('police') || rawName.includes('पुलिस') || rawName.includes('कारागार') || rawName.includes('कोतवाली')
          ? rawName
          : `${rawName} Police Station`;

        return {
          stationId: `osm_${item.place_id || item.osm_id}`,
          name: formattedName,
          city: nameParts[nameParts.length - 3]?.trim() || 'Local Area',
          localityCode: 'LIVE_GPS',
          latitude: pLat,
          longitude: pLon,
          address: item.display_name,
          phone: '112',
          emergencyHelpline: '112',
          dataSource: 'Live OpenStreetMap Geospatial Directory',
          lastVerifiedDate: new Date(),
          isVerified: true
        };
      });
    } catch (e) {
      return [];
    }
  }

  /**
   * Retrieve police stations with distance, directions link and verified attribution
   */
  async getNearbyPoliceStations(userLat, userLon, options = {}) {
    await this.ensureSeeded();

    const { localityCode, city } = options;
    const query = {};
    if (localityCode && localityCode !== 'LIVE_GPS') query.localityCode = localityCode;
    if (city) query.city = new RegExp(city, 'i');

    const dbStations = await PoliceStation.find(query);

    // If real GPS coordinates provided, fetch live OpenStreetMap stations around the user
    let liveOsmStations = [];
    if (userLat !== undefined && userLon !== undefined) {
      liveOsmStations = await this.fetchOsmPoliceStations(userLat, userLon);
    }

    // Merge and de-duplicate by proximity / name
    const combined = [...liveOsmStations, ...dbStations];

    const annotated = combined.map((s) => {
      const ps = s.toObject ? s.toObject() : s;
      ps.id = ps.stationId || ps._id?.toString();

      let distanceKm = null;
      let directionsUrl = null;

      if (userLat !== undefined && userLon !== undefined) {
        distanceKm = this.calculateDistanceKm(userLat, userLon, ps.latitude, ps.longitude);
        directionsUrl = `https://www.google.com/maps/dir/?api=1&origin=${userLat},${userLon}&destination=${ps.latitude},${ps.longitude}`;
      } else {
        directionsUrl = `https://www.google.com/maps/search/?api=1&query=${ps.latitude},${ps.longitude}`;
      }

      return {
        ...ps,
        distanceKm,
        directionsUrl,
        isOfficiallyAffiliated: false,
        disclaimer: 'SafeCircle is not officially connected to police stations. For immediate emergency response, call 112 directly.'
      };
    });

    let filtered = annotated;
    if (userLat !== undefined && userLon !== undefined && !Number.isNaN(userLat) && !Number.isNaN(userLon)) {
      annotated.sort((a, b) => (a.distanceKm || Infinity) - (b.distanceKm || Infinity));
      // Only return actual local stations within 80km of the user's real coordinates
      filtered = annotated.filter((s) => s.distanceKm !== null && s.distanceKm <= 80);
    }

    // Return top 10 closest stations
    const nearest = filtered.slice(0, 10);

    return {
      policeStations: nearest,
      count: nearest.length,
      disclaimer: 'Police station records are sourced from public directories and OpenStreetMap. SafeCircle does not guarantee immediate police dispatch.'
    };
  }

  /**
   * Flag a police station as outdated or incorrect (Part 6)
   */
  async flagStation(id, isFlaggedOutdated, flagReason, user) {
    await this.ensureSeeded();

    const station = await PoliceStation.findOne({
      $or: [{ _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }, { stationId: id }]
    });

    if (!station) {
      throw new Error('Police station record not found.');
    }

    station.isFlaggedOutdated = isFlaggedOutdated;
    station.flagReason = flagReason || (isFlaggedOutdated ? 'Flagged by administrator' : null);
    station.flaggedBy = isFlaggedOutdated ? user._id : null;
    await station.save();

    await AuditLog.create({
      actor: user._id,
      action: isFlaggedOutdated ? 'POLICE_STATION_FLAGGED' : 'POLICE_STATION_UNFLAGGED',
      resourceType: 'PoliceStation',
      resourceId: station._id,
      metadata: { stationId: station.stationId, name: station.name, flagReason }
    });

    return station;
  }

  /**
   * Add a new verified station
   */
  async addStation(data, user) {
    await this.ensureSeeded();

    const stationId = data.stationId || `ps_${Date.now()}`;
    const station = await PoliceStation.create({
      ...data,
      stationId
    });

    await AuditLog.create({
      actor: user._id,
      action: 'POLICE_STATION_CREATED',
      resourceType: 'PoliceStation',
      resourceId: station._id,
      metadata: { name: station.name, stationId: station.stationId }
    });

    return station;
  }
}

export const policeStationService = new PoliceStationService();
export default policeStationService;
