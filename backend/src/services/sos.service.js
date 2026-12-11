import { SosAlert, SosMessage, User, Locality, TrustedContact, AuditLog } from '../models/index.js';
import { SOS_STATUS, SOS_EMERGENCY_TYPES } from '../constants/statusEnums.js';
import { USER_ROLES } from '../constants/roles.js';
import { getIO } from './socket.service.js';

export class SosService {
  /**
   * Create an SOS Emergency Alert immediately
   */
  async createSosAlert(user, payload = {}) {
    const {
      latitude,
      longitude,
      accuracy,
      localityId: overrideLocality,
      emergencyType = SOS_EMERGENCY_TYPES.PHYSICAL_SAFETY,
      isPreciseLocationAvailable = true
    } = payload;

    const targetLocalityId = overrideLocality || user.locality;
    if (!targetLocalityId) {
      throw new Error('Locality is required to trigger an SOS alert.');
    }

    const locality = await Locality.findById(targetLocalityId);
    if (!locality) {
      throw new Error('Assigned locality not found.');
    }

    const hasCoordinates =
      isPreciseLocationAvailable &&
      latitude !== undefined &&
      longitude !== undefined &&
      latitude !== null &&
      longitude !== null;

    let preciseLocation;
    let approximateLocation;

    if (hasCoordinates) {
      const parsedLat = parseFloat(latitude);
      const parsedLon = parseFloat(longitude);

      preciseLocation = {
        latitude: parsedLat,
        longitude: parsedLon,
        isAvailable: true,
        accuracy: accuracy ? parseFloat(accuracy) : null
      };

      // Blurred approximate coordinates rounded to 2 decimal places (~1.1 km area)
      approximateLocation = {
        latitude: Math.round(parsedLat * 100) / 100,
        longitude: Math.round(parsedLon * 100) / 100,
        address: `${locality.name} vicinity`
      };
    } else {
      preciseLocation = {
        latitude: null,
        longitude: null,
        isAvailable: false,
        accuracy: null
      };

      approximateLocation = {
        latitude: locality.centerLatitude,
        longitude: locality.centerLongitude,
        address: `${locality.name} (General Locality Area - Precise GPS Unavailable)`
      };
    }

    const defaultMessage =
      'EMERGENCY ALERT: A SafeCircle user needs assistance. Please check this alert and respond if you are able to help.';

    const mapPreviewUrl = `https://maps.google.com/?q=${approximateLocation.latitude},${approximateLocation.longitude}`;

    // Query trusted contacts
    const userContacts = await TrustedContact.find({ user: user._id });
    const trustedContactsNotified = userContacts.map((c) => ({
      name: c.contactName,
      phone: c.contactNumber,
      notifiedAt: new Date(),
      channel: 'SMS_SIMULATED (DEV_MODE SAFEGUARD: No real SMS dispatched)'
    }));

    // Create SOS Alert Document
    const alert = await SosAlert.create({
      sender: user._id,
      senderName: user.fullName || '',
      senderEmail: user.email || '',
      locality: locality._id,
      emergencyType,
      status: SOS_STATUS.ACTIVE,
      defaultMessage,
      preciseLocation,
      approximateLocation,
      mapPreviewUrl,
      responders: [],
      trustedContactsNotified,
      lastActivityAt: new Date()
    });

    // Create Initial Broadcast Message in the Dedicated SOS Conversation
    await SosMessage.create({
      sosAlert: alert._id,
      sender: user._id,
      text: defaultMessage,
      messageType: 'ALERT_BROADCAST',
      isSender: true,
      isStaff: false
    });

    // Link active SOS to user
    await User.findByIdAndUpdate(user._id, { activeSosAlert: alert._id });

    // Audit Log
    await AuditLog.create({
      actor: user._id,
      action: 'SOS_ALERT_CREATED',
      resourceType: 'SosAlert',
      resourceId: alert._id,
      metadata: {
        emergencyType,
        hasPreciseLocation: hasCoordinates,
        trustedContactsCount: trustedContactsNotified.length
      }
    });

    // Socket.IO Broadcast to locality emergency channel
    const io = getIO();
    if (io) {
      // Public broadcast carries approximate location only
      const publicAlert = {
        _id: alert._id,
        emergencyType: alert.emergencyType,
        status: alert.status,
        defaultMessage: alert.defaultMessage,
        approximateLocation: alert.approximateLocation,
        mapPreviewUrl: alert.mapPreviewUrl,
        sender: {
          _id: user._id,
          fullName: user.fullName,
          verificationStatus: user.verificationStatus
        },
        senderName: user.fullName || '',
        locality: {
          _id: locality._id,
          name: locality.name,
          areaCode: locality.areaCode
        },
        createdAt: alert.createdAt
      };

      io.to(`locality:${locality._id}`).emit('sos_created', publicAlert);
      io.to(`locality:${locality._id}`).emit('sos_emergency_broadcast', publicAlert);
      io.to(`locality:${locality._id}`).emit('sos_notification', {
        sosId: alert._id,
        message: defaultMessage,
        approximateLocation: alert.approximateLocation
      });

      const { notificationService } = await import('./notification.service.js');
      notificationService.createAndEmit({
        locality: locality._id,
        actor: user._id,
        type: 'SOS',
        priority: 'HIGH',
        title: `EMERGENCY SOS: ${String(emergencyType || 'ASSISTANCE').replace(/_/g, ' ')}`,
        body: `${user.fullName || 'A neighbor'} needs urgent assistance near ${approximateLocation.address || locality.name}.`,
        data: { alertId: String(alert._id), localityId: String(locality._id), emergencyType }
      });

      // Exact location broadcast to Moderator and Police Admin live map room
      const exactLat = hasCoordinates ? preciseLocation.latitude : approximateLocation.latitude;
      const exactLon = hasCoordinates ? preciseLocation.longitude : approximateLocation.longitude;
      io.to('staff_sos_monitor').emit('sos_staff_created', {
        ...publicAlert,
        sender: {
          _id: user._id,
          fullName: user.fullName,
          email: user.email,
          verificationStatus: user.verificationStatus
        },
        preciseLocation,
        latitude: exactLat,
        longitude: exactLon,
        isPreciseLocation: hasCoordinates,
        preciseMapUrl: `https://www.google.com/maps/dir/?api=1&destination=${exactLat},${exactLon}`
      });
    }

    return await SosAlert.findById(alert._id)
      .populate('sender', 'fullName role verificationStatus')
      .populate('locality', 'name areaCode');
  }

  /**
   * Responder acknowledges and joins emergency assistance
   */
  async respondToSos(user, sosId, payload = {}) {
    const { notes = '', status = 'ACKNOWLEDGED' } = payload;

    if (user.verificationStatus !== 'VERIFIED') {
      throw new Error('Only verified community responders can acknowledge and assist in SOS emergencies.');
    }

    const alert = await SosAlert.findById(sosId).populate('sender', 'fullName');
    if (!alert) {
      throw new Error('SOS alert not found.');
    }

    if ([SOS_STATUS.CLOSED, SOS_STATUS.CANCELLED].includes(alert.status)) {
      throw new Error(`Cannot respond to an SOS alert that is already ${alert.status}.`);
    }

    const alreadyResponded = alert.responders.some(
      (r) => r.user.toString() === user._id.toString()
    );

    if (!alreadyResponded) {
      alert.responders.push({
        user: user._id,
        acknowledgedAt: new Date(),
        status,
        notes
      });
    }

    if (alert.status === SOS_STATUS.ACTIVE) {
      alert.status = SOS_STATUS.RESPONDER_ACKNOWLEDGED;
    }
    alert.lastActivityAt = new Date();
    await alert.save();

    // Create System Update in Conversation
    const sysMsg = await SosMessage.create({
      sosAlert: alert._id,
      sender: user._id,
      text: `${user.fullName} (Verified Community Responder) has acknowledged the emergency and offered assistance.`,
      messageType: 'SYSTEM_UPDATE',
      isSender: false,
      isStaff: false
    });

    await AuditLog.create({
      actor: user._id,
      action: 'SOS_RESPONDER_ACKNOWLEDGED',
      resourceType: 'SosAlert',
      resourceId: alert._id,
      metadata: { responderRole: user.role }
    });

    const io = getIO();
    if (io) {
      io.to(`sos:${alert._id}`).emit('sos_acknowledged', {
        sosId: alert._id,
        responder: {
          _id: user._id,
          fullName: user.fullName,
          verificationStatus: user.verificationStatus
        },
        newStatus: alert.status
      });

      io.to(`sos:${alert._id}`).emit('sos_message', {
        ...sysMsg.toObject(),
        sender: { _id: user._id, fullName: user.fullName, role: user.role }
      });
      io.to(`user:${alert.sender}`).emit('sos_message', {
        ...sysMsg.toObject(),
        sender: { _id: user._id, fullName: user.fullName, role: user.role }
      });

      const { notificationService } = await import('./notification.service.js');
      notificationService.createAndEmit({
        recipient: alert.sender,
        actor: user._id,
        type: 'SOS',
        priority: 'HIGH',
        title: `Responder Dispatched (${user.role === 'POLICE_ADMIN' ? 'Police' : 'Responder'})`,
        body: `${user.fullName || 'Authority responder'} has acknowledged your SOS and is responding.`,
        data: { alertId: String(alert._id) }
      });
    }

    return await SosAlert.findById(alert._id)
      .populate('sender', 'fullName verificationStatus')
      .populate('responders.user', 'fullName verificationStatus role');
  }

  /**
   * Check if user is authorized to access the dedicated SOS conversation
   */
  async verifyConversationAccess(user, sosId) {
    const alert = await SosAlert.findById(sosId).populate('sender', 'fullName role verificationStatus email');
    if (!alert) {
      throw new Error('SOS alert not found.');
    }

    const isStaff = [USER_ROLES.MODERATOR, USER_ROLES.POLICE_ADMIN].includes(user.role);
    const senderId = alert.sender?._id || alert.sender;
    const isSender = Boolean(senderId && senderId.toString() === user._id.toString());
    const isResponder = alert.responders.some(
      (r) => r.user.toString() === user._id.toString()
    );

    if (!isStaff && !isSender && !isResponder) {
      const error = new Error('Access denied: You are not an authorized participant in this SOS emergency conversation.');
      error.statusCode = 403;
      throw error;
    }

    return { alert, isSender, isResponder, isStaff };
  }

  /**
   * Retrieve messages for dedicated SOS conversation
   */
  async getConversation(user, sosId) {
    const { alert, isSender, isStaff } = await this.verifyConversationAccess(user, sosId);

    const messages = await SosMessage.find({ sosAlert: alert._id })
      .populate('sender', 'fullName role verificationStatus')
      .sort({ createdAt: 1 });

    const alertDoc = alert.toObject();
    if (!alertDoc.senderName && alertDoc.sender?.fullName) {
      alertDoc.senderName = alertDoc.sender.fullName;
    }

    // Exact coordinates restricted: only sender, authorized responders, and police/moderators see precise GPS
    if (!isSender && !isStaff && alert.status === SOS_STATUS.CLOSED) {
      delete alertDoc.preciseLocation;
    }

    return {
      alert: alertDoc,
      messages,
      participantCount: alert.responders.length + 1
    };
  }

  /**
   * Post message inside dedicated SOS conversation
   */
  async postMessage(user, sosId, text) {
    const { alert, isSender, isStaff } = await this.verifyConversationAccess(user, sosId);

    if ([SOS_STATUS.CLOSED, SOS_STATUS.CANCELLED].includes(alert.status)) {
      throw new Error(`Cannot post in a ${alert.status} SOS conversation.`);
    }

    const message = await SosMessage.create({
      sosAlert: alert._id,
      sender: user._id,
      text: text.trim(),
      messageType: 'STANDARD',
      isSender,
      isStaff
    });

    alert.lastActivityAt = new Date();
    await alert.save();

    const populated = await SosMessage.findById(message._id).populate(
      'sender',
      'fullName role verificationStatus'
    );

    const io = getIO();
    if (io) {
      io.to(`sos:${alert._id}`).emit('sos_message', populated);
      io.to(`user:${alert.sender?._id || alert.sender}`).emit('sos_message', populated);
      io.to('staff_sos_monitor').emit('sos_message', populated);

      if (!isSender) {
        const { notificationService } = await import('./notification.service.js');
        notificationService.createAndEmit({
          recipient: alert.sender?._id || alert.sender,
          actor: user._id,
          type: 'SOS',
          priority: 'HIGH',
          title: `${user.role === 'POLICE_ADMIN' ? 'Police Message' : 'SOS Responder Message'} from ${user.fullName || 'Responder'}`,
          body: text.trim().slice(0, 140),
          data: { alertId: String(alert._id) }
        });
      }
    }

    return populated;
  }

  /**
   * Close SOS alert
   */
  async closeSos(user, sosId, notes = '') {
    const alert = await SosAlert.findById(sosId);
    if (!alert) {
      throw new Error('SOS alert not found.');
    }

    const isSender = alert.sender.toString() === user._id.toString();
    const isStaff = [USER_ROLES.MODERATOR, USER_ROLES.POLICE_ADMIN].includes(user.role);

    if (!isSender && !isStaff) {
      const error = new Error('Only the SOS sender or an authorized community moderator can resolve an SOS alert.');
      error.statusCode = 403;
      throw error;
    }

    alert.status = SOS_STATUS.CLOSED;
    alert.closedAt = new Date();
    alert.closedBy = user._id;
    await alert.save();

    await User.findByIdAndUpdate(alert.sender, { activeSosAlert: null });

    const closeMsg = await SosMessage.create({
      sosAlert: alert._id,
      sender: user._id,
      text: `SOS Emergency Alert has been marked CLOSED by ${user.fullName}. Notes: ${notes || 'Assistance completed.'}`,
      messageType: 'SYSTEM_UPDATE',
      isSender,
      isStaff
    });

    await AuditLog.create({
      actor: user._id,
      action: 'SOS_ALERT_CLOSED',
      resourceType: 'SosAlert',
      resourceId: alert._id,
      metadata: { closedByRole: user.role, notes }
    });

    const io = getIO();
    if (io) {
      io.to(`sos:${alert._id}`).emit('sos_closed', {
        sosId: alert._id,
        closedBy: user.fullName,
        closedAt: alert.closedAt
      });
      io.to(`sos:${alert._id}`).emit('sos_status_updated', {
        sosId: alert._id,
        status: SOS_STATUS.CLOSED
      });
      io.to(`locality:${alert.locality}`).emit('sos_status_updated', {
        sosId: alert._id,
        status: SOS_STATUS.CLOSED
      });
      io.to('staff_sos_monitor').emit('sos_status_updated', {
        sosId: alert._id,
        status: SOS_STATUS.CLOSED
      });
    }

    return alert;
  }

  /**
   * Cancel accidental SOS alert
   */
  async cancelSos(user, sosId, reason = 'Accidental activation') {
    const alert = await SosAlert.findById(sosId);
    if (!alert) {
      throw new Error('SOS alert not found.');
    }

    const isSender = alert.sender.toString() === user._id.toString();
    const isStaff = [USER_ROLES.MODERATOR, USER_ROLES.POLICE_ADMIN].includes(user.role);

    if (!isSender && !isStaff) {
      const error = new Error('Only the sender or moderator can cancel this SOS alert.');
      error.statusCode = 403;
      throw error;
    }

    alert.status = SOS_STATUS.CANCELLED;
    alert.closedAt = new Date();
    alert.closedBy = user._id;
    alert.cancellationReason = reason;
    await alert.save();

    await User.findByIdAndUpdate(alert.sender, { activeSosAlert: null });

    await AuditLog.create({
      actor: user._id,
      action: 'SOS_ALERT_CANCELLED',
      resourceType: 'SosAlert',
      resourceId: alert._id,
      metadata: { reason }
    });

    const io = getIO();
    if (io) {
      io.to(`sos:${alert._id}`).emit('sos_status_updated', {
        sosId: alert._id,
        status: SOS_STATUS.CANCELLED,
        reason
      });
      io.to(`locality:${alert.locality}`).emit('sos_status_updated', {
        sosId: alert._id,
        status: SOS_STATUS.CANCELLED
      });
      io.to('staff_sos_monitor').emit('sos_status_updated', {
        sosId: alert._id,
        status: SOS_STATUS.CANCELLED
      });
    }

    return alert;
  }
}

export const sosService = new SosService();
export default sosService;

