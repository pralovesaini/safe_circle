import { policeStationService } from '../services/policeStation.service.js';
import { emergencyPlacesService } from '../services/emergencyPlaces.service.js';
import { SosAlert } from '../models/index.js';
import { SOS_STATUS } from '../constants/statusEnums.js';
import { USER_ROLES } from '../constants/roles.js';

/**
 * GET /api/map/places
 * List nearby emergency places: Police, Hospitals, Fire Stations, Emergency Services
 */
export const getNearbyPlaces = async (req, res, next) => {
  try {
    const { latitude, longitude, category = 'ALL', radiusKm = 20 } = req.query;

    const lat = latitude !== undefined ? parseFloat(latitude) : undefined;
    const lon = longitude !== undefined ? parseFloat(longitude) : undefined;

    if (lat === undefined || lon === undefined || Number.isNaN(lat) || Number.isNaN(lon)) {
      return res.status(400).json({
        success: false,
        message: 'Valid latitude and longitude query parameters are required.'
      });
    }

    const result = await emergencyPlacesService.getNearbyPlaces(lat, lon, {
      category,
      radiusKm
    });

    res.status(200).json({
      success: true,
      data: result
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/map/police-stations
 * List verified police stations with distance, directions, and attribution
 */
export const getPoliceStations = async (req, res, next) => {
  try {
    const { latitude, longitude, localityCode, city } = req.query;

    const lat = latitude !== undefined ? parseFloat(latitude) : undefined;
    const lon = longitude !== undefined ? parseFloat(longitude) : undefined;

    const result = await policeStationService.getNearbyPoliceStations(lat, lon, {
      localityCode,
      city
    });

    res.status(200).json({
      success: true,
      data: {
        ...result,
        emergencyHelpline: '112'
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/map/active-sos
 * Retrieve active SOS markers for live map:
 * - Citizens see approximate coordinates for their locality
 * - Moderators & Police Admins see ALL active SOS alerts across localities with exact GPS coordinates
 */
export const getActiveSosMarkers = async (req, res, next) => {
  try {
    const user = req.user;
    const { locality } = req.query;
    const isStaff = [USER_ROLES.MODERATOR, USER_ROLES.POLICE_ADMIN].includes(user.role);

    const query = {
      status: {
        $in: [
          SOS_STATUS.ACTIVE,
          SOS_STATUS.RESPONDER_ACKNOWLEDGED,
          SOS_STATUS.ASSISTANCE_IN_PROGRESS
        ]
      }
    };

    if (locality && /^[0-9a-fA-F]{24}$/.test(String(locality)) && !isStaff) {
      query.locality = locality;
    } else if (!isStaff && user.locality) {
      query.locality = user.locality;
    }

    const alerts = await SosAlert.find(query)
      .populate('sender', 'fullName verificationStatus email')
      .populate('locality', 'name areaCode')
      .sort({ createdAt: -1 });

    const markers = alerts.map((a) => {
      const hasPrecise = isStaff && a.preciseLocation?.isAvailable && a.preciseLocation?.latitude != null;
      const lat = hasPrecise ? a.preciseLocation.latitude : a.approximateLocation?.latitude;
      const lon = hasPrecise ? a.preciseLocation.longitude : a.approximateLocation?.longitude;

      return {
        id: a._id,
        emergencyType: a.emergencyType,
        status: a.status,
        latitude: lat,
        longitude: lon,
        approximateLatitude: lat,
        approximateLongitude: lon,
        isPreciseLocation: hasPrecise,
        address: a.approximateLocation?.address || a.locality?.name || 'Locality vicinity',
        localityName: a.locality?.name || 'Assigned Ward',
        senderName: isStaff ? (a.sender?.fullName || 'Citizen') : undefined,
        senderEmail: isStaff ? a.sender?.email : undefined,
        responderCount: a.responders.length,
        directionsUrl: `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`,
        createdAt: a.createdAt,
        lastActivityAt: a.lastActivityAt
      };
    });

    res.status(200).json({
      success: true,
      data: {
        count: markers.length,
        isStaffView: isStaff,
        markers
      }
    });
  } catch (error) {
    next(error);
  }
};

