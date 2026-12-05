import { locationSharingService } from '../services/locationSharing.service.js';

/**
 * POST /api/location/share
 * Enable or refresh opted-in nearby location sharing
 */
export const shareLocation = async (req, res, next) => {
  try {
    const user = req.user;
    const { latitude, longitude, durationMinutes = 15 } = req.body;

    const result = await locationSharingService.shareLocation(
      user,
      { latitude, longitude },
      durationMinutes
    );

    res.status(200).json({
      success: true,
      message: 'Nearby location sharing enabled successfully.',
      data: result
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/location/revoke
 * Immediately revoke location sharing and clear coordinates
 */
export const revokeLocation = async (req, res, next) => {
  try {
    const user = req.user;

    const result = await locationSharingService.revokeLocation(user);

    res.status(200).json({
      success: true,
      message: 'Location sharing revoked.',
      data: result
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/location/sharing-status
 * Inspect current user location sharing status
 */
export const getSharingStatus = async (req, res, next) => {
  try {
    const user = req.user;

    const status = await locationSharingService.getSharingStatus(user);

    res.status(200).json({
      success: true,
      data: status
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/map/nearby-users
 * Query opted-in users within 500-metre radius (Checked on backend)
 */
export const getNearbyUsers = async (req, res, next) => {
  try {
    const user = req.user;
    const { latitude, longitude, radiusMeters = 500 } = req.query;

    if (latitude === undefined || longitude === undefined) {
      return res.status(400).json({
        success: false,
        message: 'Center coordinates (latitude and longitude) are required to query nearby users.'
      });
    }

    const lat = parseFloat(latitude);
    const lon = parseFloat(longitude);

    const result = await locationSharingService.getNearbyUsers(
      user,
      lat,
      lon,
      parseFloat(radiusMeters)
    );

    res.status(200).json({
      success: true,
      data: result
    });
  } catch (error) {
    next(error);
  }
};

