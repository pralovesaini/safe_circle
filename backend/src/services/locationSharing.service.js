import { User, AuditLog } from '../models/index.js';

export class LocationSharingService {
  /**
   * Calculate Haversine distance in meters
   */
  calculateDistanceMeters(lat1, lon1, lat2, lon2) {
    if (lat1 === undefined || lon1 === undefined || lat2 === undefined || lon2 === undefined) {
      return Infinity;
    }
    const R = 6371e3; // meters
    const rad = Math.PI / 180;
    const dLat = (lat2 - lat1) * rad;
    const dLon = (lon2 - lon1) * rad;

    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);

    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  /**
   * Blur coordinates to approximate location (~100m grid) for public privacy
   */
  blurCoordinates(lat, lon) {
    return {
      approximateLatitude: Math.round(lat * 1000) / 1000,
      approximateLongitude: Math.round(lon * 1000) / 1000
    };
  }

  /**
   * Enable or update opted-in nearby location sharing (Consent-based, Part 7)
   */
  async shareLocation(user, coords, durationMinutes = 15) {
    const { latitude, longitude } = coords;

    if (latitude === undefined || longitude === undefined || latitude === null || longitude === null) {
      throw new Error('Valid latitude and longitude are required to enable nearby location sharing.');
    }

    const lat = parseFloat(latitude);
    const lon = parseFloat(longitude);

    if (isNaN(lat) || isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      throw new Error('Coordinates out of physical bounds.');
    }

    const { approximateLatitude, approximateLongitude } = this.blurCoordinates(lat, lon);

    const now = new Date();
    const expiresAt = new Date(now.getTime() + durationMinutes * 60 * 1000);

    const updatedUser = await User.findByIdAndUpdate(
      user._id,
      {
        locationSharing: {
          isEnabled: true,
          latitude: lat,
          longitude: lon,
          approximateLatitude,
          approximateLongitude,
          updatedAt: now,
          expiresAt,
          consentGrantedAt: now
        }
      },
      { new: true }
    );

    await AuditLog.create({
      actor: user._id,
      action: 'LOCATION_SHARING_ENABLED',
      resourceType: 'User',
      resourceId: user._id,
      metadata: { durationMinutes, expiresAt }
    });

    return {
      isSharing: true,
      approximateLatitude,
      approximateLongitude,
      updatedAt: now,
      expiresAt,
      sharingDurationMinutes: durationMinutes,
      message: 'Nearby location sharing is active. Only approximate location will be visible to nearby community members.'
    };
  }

  /**
   * Immediately revoke location sharing
   */
  async revokeLocation(user) {
    await User.findByIdAndUpdate(user._id, {
      locationSharing: {
        isEnabled: false,
        latitude: null,
        longitude: null,
        approximateLatitude: null,
        approximateLongitude: null,
        updatedAt: null,
        expiresAt: null,
        consentGrantedAt: null
      }
    });

    await AuditLog.create({
      actor: user._id,
      action: 'LOCATION_SHARING_REVOKED',
      resourceType: 'User',
      resourceId: user._id,
      metadata: { revokedAt: new Date() }
    });

    return {
      isSharing: false,
      message: 'Location sharing revoked immediately. Your coordinates have been cleared.'
    };
  }

  /**
   * Get user's current sharing status
   */
  async getSharingStatus(user) {
    const freshUser = await User.findById(user._id);
    const sharing = freshUser.locationSharing || {};
    const now = new Date();

    const isActive =
      sharing.isEnabled &&
      sharing.expiresAt &&
      new Date(sharing.expiresAt) > now;

    return {
      isEnabled: !!isActive,
      expiresAt: isActive ? sharing.expiresAt : null,
      updatedAt: isActive ? sharing.updatedAt : null,
      approximateCoordinatesExposed: isActive
        ? {
            latitude: sharing.approximateLatitude,
            longitude: sharing.approximateLongitude
          }
        : null
    };
  }

  /**
   * Query nearby opted-in users within 500-metre radius (Checked strictly on backend, Part 6)
   */
  async getNearbyUsers(requestingUser, centerLat, centerLon, radiusMeters = 500) {
    const now = new Date();
    // Exclude stale updates older than 15 minutes
    const freshnessCutoff = new Date(now.getTime() - 15 * 60 * 1000);

    // Find all users who have explicitly opted in, non-expired, and updated recently
    const candidateUsers = await User.find({
      _id: { $ne: requestingUser._id },
      isActive: true,
      'locationSharing.isEnabled': true,
      'locationSharing.expiresAt': { $gt: now },
      'locationSharing.updatedAt': { $gte: freshnessCutoff }
    }).select('fullName role verificationStatus locationSharing');

    const nearbyList = [];

    for (const u of candidateUsers) {
      const sharing = u.locationSharing;
      if (!sharing || sharing.latitude === null || sharing.longitude === null) continue;

      const distanceMeters = this.calculateDistanceMeters(
        centerLat,
        centerLon,
        sharing.latitude,
        sharing.longitude
      );

      // Strict backend 500m radius filter
      if (distanceMeters <= radiusMeters) {
        // Obfuscate / blur coordinates for privacy protection
        const isVerified = u.verificationStatus === 'VERIFIED';
        nearbyList.push({
          id: u._id,
          displayName: `${u.fullName.split(' ')[0]} (Community Member)`,
          isVerifiedResponder: isVerified,
          role: u.role,
          approximateLatitude: sharing.approximateLatitude,
          approximateLongitude: sharing.approximateLongitude,
          distanceMeters: Math.round(distanceMeters),
          lastUpdated: sharing.updatedAt
        });
      }
    }

    return {
      userCount: nearbyList.length,
      radiusMeters,
      users: nearbyList,
      nearbyUsers: nearbyList
    };
  }
}

export const locationSharingService = new LocationSharingService();
export default locationSharingService;

