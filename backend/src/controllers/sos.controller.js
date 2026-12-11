import { SosAlert, TrustedContact } from '../models/index.js';
import { sosService } from '../services/sos.service.js';
import { SOS_STATUS } from '../constants/statusEnums.js';
import { USER_ROLES } from '../constants/roles.js';

/**
 * GET /api/sos/contacts
 * Retrieve user's configured emergency contacts
 */
export const getContacts = async (req, res, next) => {
  try {
    const user = req.user;
    const contacts = await TrustedContact.find({ user: user._id });
    res.status(200).json({
      success: true,
      data: { contacts }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/sos/contacts
 * Add a new trusted contact
 */
export const addContact = async (req, res, next) => {
  try {
    const user = req.user;
    const { name, contactName, phone, contactNumber } = req.body;
    const cName = contactName || name;
    const cNumber = contactNumber || phone;

    if (!cName || !cNumber) {
      return res.status(400).json({
        success: false,
        message: 'Contact name and valid phone number are required.'
      });
    }

    const contact = await TrustedContact.create({
      user: user._id,
      contactName: cName,
      contactNumber: cNumber
    });

    res.status(201).json({
      success: true,
      message: 'Trusted contact added successfully.',
      data: { contact }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/sos/contacts/:id
 * Remove a trusted contact
 */
export const deleteContact = async (req, res, next) => {
  try {
    const user = req.user;
    const { id } = req.params;
    await TrustedContact.findOneAndDelete({ _id: id, user: user._id });
    res.status(200).json({
      success: true,
      message: 'Trusted contact removed.'
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/sos
 * Trigger immediate SOS Emergency Alert
 */
export const createSos = async (req, res, next) => {
  try {
    const user = req.user;
    const {
      latitude,
      longitude,
      accuracy,
      localityId,
      emergencyType,
      isPreciseLocationAvailable = true
    } = req.body;

    const alert = await sosService.createSosAlert(user, {
      latitude,
      longitude,
      accuracy,
      localityId,
      emergencyType,
      isPreciseLocationAvailable
    });

    res.status(201).json({
      success: true,
      message: 'SOS Emergency Alert activated immediately. Nearby verified responders and trusted contacts have been alerted.',
      data: { alert }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/sos/active
 * Retrieve active emergency alerts for user's locality
 */
export const getActiveSos = async (req, res, next) => {
  try {
    const user = req.user;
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

    if (!isStaff && user.locality) {
      query.locality = user.locality;
    }

    const alerts = await SosAlert.find(query)
      .populate('sender', 'fullName verificationStatus')
      .populate('locality', 'name areaCode')
      .sort({ createdAt: -1 });

    // Public privacy filtering
    const sanitized = alerts.map((a) => {
      const doc = a.toObject();
      if (!doc.senderName && doc.sender?.fullName) {
        doc.senderName = doc.sender.fullName;
      }
      if (!doc.sender || !doc.sender.fullName) {
        const resolved = doc.senderName || `Citizen #${String(doc._id).slice(-4)}`;
        doc.sender = { ...(doc.sender || {}), fullName: resolved };
      }
      const isSender = doc.sender?._id?.toString() === user._id.toString();
      if (!isStaff && !isSender) {
        // Expose only approximate coordinates in public listings
        delete doc.preciseLocation;
      }
      return doc;
    });

    res.status(200).json({
      success: true,
      data: { alerts: sanitized }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/sos/:id
 * Retrieve SOS alert details
 */
export const getSosById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const user = req.user;
    const isStaff = [USER_ROLES.MODERATOR, USER_ROLES.POLICE_ADMIN].includes(user.role);

    const alert = await SosAlert.findById(id)
      .populate('sender', 'fullName role verificationStatus')
      .populate('locality', 'name areaCode')
      .populate('responders.user', 'fullName role verificationStatus');

    if (!alert) {
      return res.status(404).json({
        success: false,
        message: 'SOS alert not found.'
      });
    }

    const doc = alert.toObject();
    if (!doc.senderName && doc.sender?.fullName) {
      doc.senderName = doc.sender.fullName;
    }
    if (!doc.sender || !doc.sender.fullName) {
      const resolved = doc.senderName || `Citizen #${String(doc._id).slice(-4)}`;
      doc.sender = { ...(doc.sender || {}), fullName: resolved };
    }
    const isSender = doc.sender?._id?.toString() === user._id.toString();
    const isResponder = doc.responders.some(
      (r) => r.user?._id?.toString() === user._id.toString()
    );

    // Exact GPS protected: only sender, acknowledged responders, and staff can view precise coordinates
    if (!isSender && !isResponder && !isStaff) {
      delete doc.preciseLocation;
    }

    res.status(200).json({
      success: true,
      data: { alert: doc }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/sos/:id/respond
 * Verified community responder acknowledges alert
 */
export const respondToSos = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { notes, status } = req.body;
    const user = req.user;

    const updatedAlert = await sosService.respondToSos(user, id, { notes, status });

    res.status(200).json({
      success: true,
      message: 'You have acknowledged the emergency alert and joined as an authorized responder.',
      data: { alert: updatedAlert }
    });
  } catch (error) {
    res.status(error.statusCode || 400).json({
      success: false,
      message: error.message
    });
  }
};

/**
 * GET /api/sos/:id/conversation
 * Access dedicated emergency conversation
 */
export const getSosConversation = async (req, res, next) => {
  try {
    const { id } = req.params;
    const user = req.user;

    const conversationData = await sosService.getConversation(user, id);

    res.status(200).json({
      success: true,
      data: conversationData
    });
  } catch (error) {
    if (error.statusCode === 403) {
      return res.status(403).json({
        success: false,
        message: error.message
      });
    }
    next(error);
  }
};

/**
 * POST /api/sos/:id/messages
 * Send message inside dedicated SOS conversation
 */
export const postSosMessage = async (req, res, next) => {
  try {
    const { id } = req.params;
    const msgText = req.body.text || req.body.message || '';
    const user = req.user;

    if (!msgText || !msgText.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Message text cannot be empty.'
      });
    }

    const message = await sosService.postMessage(user, id, msgText);

    res.status(201).json({
      success: true,
      data: { message }
    });
  } catch (error) {
    if (error.statusCode === 403) {
      return res.status(403).json({
        success: false,
        message: error.message
      });
    }
    next(error);
  }
};

/**
 * PATCH /api/sos/:id/close
 * Close SOS emergency alert
 */
export const closeSos = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { notes } = req.body;
    const user = req.user;

    const alert = await sosService.closeSos(user, id, notes);

    res.status(200).json({
      success: true,
      message: 'SOS Emergency Alert has been marked CLOSED.',
      data: { alert }
    });
  } catch (error) {
    if (error.statusCode === 403) {
      return res.status(403).json({
        success: false,
        message: error.message
      });
    }
    next(error);
  }
};

/**
 * POST /api/sos/:id/cancel
 * Cancel accidental SOS alert
 */
export const cancelSos = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;
    const user = req.user;

    const alert = await sosService.cancelSos(user, id, reason);

    res.status(200).json({
      success: true,
      message: 'SOS Alert has been cancelled.',
      data: { alert }
    });
  } catch (error) {
    if (error.statusCode === 403) {
      return res.status(403).json({
        success: false,
        message: error.message
      });
    }
    next(error);
  }
};
