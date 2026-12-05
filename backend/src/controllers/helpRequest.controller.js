import { HelpRequest, Locality } from '../models/index.js';
import { HELP_REQUEST_STATUS } from '../constants/statusEnums.js';

export const createHelpRequest = async (req, res, next) => {
  try {
    const user = req.user;
    const {
      description,
      title,
      locality,
      approximateLatitude,
      approximateLongitude,
      latitude,
      longitude,
      expiresInHours = 24
    } = req.body;

    const targetLocality = locality || user.locality;

    if (!targetLocality) {
      return res.status(400).json({
        success: false,
        message: 'Locality is required to create a help request.'
      });
    }

    let lat = approximateLatitude !== undefined ? approximateLatitude : latitude;
    let lng = approximateLongitude !== undefined ? approximateLongitude : longitude;

    if (lat === undefined || lng === undefined) {
      const locDoc = await Locality.findById(targetLocality).select('centerLatitude centerLongitude');
      if (locDoc) {
        lat = locDoc.centerLatitude;
        lng = locDoc.centerLongitude;
      }
    }

    if (lat === undefined || lng === undefined || Number.isNaN(Number(lat)) || Number.isNaN(Number(lng))) {
      return res.status(400).json({
        success: false,
        message: 'Valid GPS or locality coordinates are required to create a help request.'
      });
    }

    const helpDesc = description || title || 'Community assistance request';

    const expiresAt = new Date(Date.now() + expiresInHours * 3600 * 1000);

    const helpRequest = await HelpRequest.create({
      requester: user._id,
      locality: targetLocality,
      description: helpDesc,
      approximateLatitude: lat,
      approximateLongitude: lng,
      status: HELP_REQUEST_STATUS.OPEN,
      expiresAt
    });

    res.status(201).json({
      success: true,
      data: { helpRequest }
    });
  } catch (error) {
    next(error);
  }
};

export const getHelpRequests = async (req, res, next) => {
  try {
    const { locality, status } = req.query;
    const query = {};
    if (locality) query.locality = locality;
    if (status) query.status = status;

    const requests = await HelpRequest.find(query)
      .populate('requester', 'fullName verificationStatus')
      .populate('locality', 'name areaCode')
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      data: { requests }
    });
  } catch (error) {
    next(error);
  }
};

