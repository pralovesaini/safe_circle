import {
  User,
  Report,
  IncidentCluster,
  SosAlert,
  SosMessage,
  ChatMessage,
  Notice,
  HelpRequest,
  AuditLog,
  Locality,
  PoliceStation,
  KycSubmission
} from '../models/index.js';
import { ModelEvaluator } from '../ai/evaluation/evaluator.js';
import { LocalHinglishNlpProvider } from '../ai/providers/localHinglishNlpProvider.js';
import { policeStationService } from '../services/policeStation.service.js';
import { getIO } from '../services/socket.service.js';
import { SOS_STATUS, REPORT_STATUS } from '../constants/statusEnums.js';

/**
 * GET /api/admin/overview
 * Realtime system operational metrics and overview stats (Part 1)
 */
export const getOverview = async (req, res, next) => {
  try {
    const [
      totalReports,
      pendingReports,
      resolvedReports,
      totalClusters,
      activeSosCount,
      totalUsers,
      pendingVerifications,
      verifiedUsers,
      flaggedSpamMessages,
      totalAuditLogs,
      pendingKycCount
    ] = await Promise.all([
      Report.countDocuments(),
      Report.countDocuments({ reportStatus: REPORT_STATUS.REPORTED }),
      Report.countDocuments({ reportStatus: REPORT_STATUS.RESOLVED }),
      IncidentCluster.countDocuments(),
      SosAlert.countDocuments({
        status: { $in: [SOS_STATUS.ACTIVE, SOS_STATUS.RESPONDER_ACKNOWLEDGED, SOS_STATUS.ASSISTANCE_IN_PROGRESS] }
      }),
      User.countDocuments(),
      User.countDocuments({ verificationStatus: 'PENDING' }),
      User.countDocuments({ verificationStatus: 'VERIFIED' }),
      ChatMessage.countDocuments({
        $or: [{ 'aiModeration.isSpam': true }, { 'reports.0': { $exists: true } }]
      }),
      AuditLog.countDocuments(),
      KycSubmission.countDocuments({ status: 'PENDING' })
    ]);

    const recentAuditLogs = await AuditLog.find()
      .populate('actor', 'fullName role')
      .sort({ timestamp: -1 })
      .limit(6);

    const activeSosRaw = await SosAlert.find({
      status: { $in: [SOS_STATUS.ACTIVE, SOS_STATUS.RESPONDER_ACKNOWLEDGED, SOS_STATUS.ASSISTANCE_IN_PROGRESS] }
    })
      .populate('sender', 'fullName email role verificationStatus')
      .populate('locality', 'name areaCode')
      .sort({ createdAt: -1 })
      .limit(5);

    const activeSosAlerts = activeSosRaw.map((a) => enrichSosAlertSender(a));

    const recentReports = await Report.find()
      .populate('locality', 'name areaCode')
      .sort({ createdAt: -1 })
      .limit(6);

    const statsObj = {
      reports: totalReports,
      totalReports,
      pendingReports,
      resolvedReports,
      clusters: totalClusters,
      totalClusters,
      activeSos: activeSosCount,
      activeSosCount,
      users: totalUsers,
      totalUsers,
      pendingVerifications,
      verifiedUsers,
      flaggedSpamMessages,
      totalAuditLogs,
      pendingKycCount
    };

    res.status(200).json({
      success: true,
      data: {
        stats: statsObj,
        counts: statsObj,
        recentAuditLogs,
        recentAudits: recentAuditLogs,
        activeSosAlerts,
        recentReports
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/admin/users
 * User directory with verification filters (Part 2)
 */
export const getUsers = async (req, res, next) => {
  try {
    const { role, verificationStatus, search, page = 1, limit = 25 } = req.query;
    const query = {};

    if (role) query.role = role;
    if (verificationStatus) query.verificationStatus = verificationStatus;
    if (search) {
      query.$or = [
        { fullName: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } }
      ];
    }

    const skip = (parseInt(page, 10) - 1) * parseInt(limit, 10);
    const totalCount = await User.countDocuments(query);

    const users = await User.find(query)
      .populate('locality', 'name areaCode')
      .populate('latestKycId', 'status verificationCode idType idNumberMasked storageProvider videoUrl documentPhotoUrl createdAt reviewNotes')
      .select('-password')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit, 10))
      .lean();

    res.status(200).json({
      success: true,
      data: {
        users,
        pagination: {
          totalCount,
          currentPage: parseInt(page, 10),
          totalPages: Math.ceil(totalCount / parseInt(limit, 10))
        }
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/admin/users/:id/details
 * Retrieve complete citizen profile + all recorded Video KYC details & history for Police inspection
 */
export const getUserDetails = async (req, res, next) => {
  try {
    const { id } = req.params;
    const targetUser = await User.findById(id)
      .populate('locality', 'name areaCode centerLatitude centerLongitude')
      .select('-password')
      .lean();

    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const [kycSubmissions, reportsCount, sosCount] = await Promise.all([
      KycSubmission.find({ user: targetUser._id })
        .populate('locality', 'name areaCode')
        .populate('reviewedBy', 'fullName role')
        .sort({ createdAt: -1 })
        .lean(),
      Report.countDocuments({ user: targetUser._id }),
      SosAlert.countDocuments({ sender: targetUser._id })
    ]);

    res.status(200).json({
      success: true,
      data: {
        user: targetUser,
        latestKyc: kycSubmissions[0] || null,
        kycHistory: kycSubmissions,
        activityStats: {
          reportsCount,
          sosCount
        }
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/admin/users/:id/verify
 * Moderator decision on citizen verification request (Part 2)
 */
export const verifyUser = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { verificationStatus, notes = '' } = req.body;
    const reviewer = req.user;

    if (!['VERIFIED', 'UNVERIFIED', 'PENDING'].includes(verificationStatus)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid verificationStatus. Must be VERIFIED, UNVERIFIED, or PENDING.'
      });
    }

    const targetUser = await User.findById(id);
    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const previousStatus = targetUser.verificationStatus;
    targetUser.verificationStatus = verificationStatus;
    await targetUser.save();

    await AuditLog.create({
      actor: reviewer._id,
      action: 'USER_VERIFICATION_STATUS_UPDATED',
      resourceType: 'User',
      resourceId: targetUser._id,
      metadata: {
        targetUserEmail: targetUser.email,
        previousStatus,
        newStatus: verificationStatus,
        notes
      }
    });

    res.status(200).json({
      success: true,
      message: `User verification status set to ${verificationStatus}.`,
      data: {
        verificationStatus: targetUser.verificationStatus,
        user: {
          _id: targetUser._id,
          fullName: targetUser.fullName,
          email: targetUser.email,
          verificationStatus: targetUser.verificationStatus
        }
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/admin/users/:id/restrict
 * Apply temporary messaging restriction (Part 3)
 */
export const restrictUserMessaging = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { durationMinutes = 30, reason = 'Repeated spam / Community rule violation' } = req.body;
    const reviewer = req.user;

    const targetUser = await User.findById(id);
    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const restrictedUntil = durationMinutes > 0 ? new Date(Date.now() + durationMinutes * 60000) : null;
    targetUser.messagingRestrictedUntil = restrictedUntil;
    await targetUser.save();

    await AuditLog.create({
      actor: reviewer._id,
      action: durationMinutes > 0 ? 'USER_MESSAGING_RESTRICTED' : 'USER_MESSAGING_RESTRICTION_LIFTED',
      resourceType: 'User',
      resourceId: targetUser._id,
      metadata: { durationMinutes, reason, restrictedUntil }
    });

    res.status(200).json({
      success: true,
      message: durationMinutes > 0
        ? `Messaging restricted for ${durationMinutes} minutes.`
        : 'Messaging restrictions lifted.',
      data: {
        userId: targetUser._id,
        messagingRestrictedUntil: targetUser.messagingRestrictedUntil
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/admin/chat/reported-messages
 * Retrieve messages flagged by spam AI or reported by community members (Part 3)
 */
export const getReportedMessages = async (req, res, next) => {
  try {
    const { locality } = req.query;
    const query = {
      isDeleted: false,
      $or: [
        { 'reports.0': { $exists: true } },
        { 'aiModeration.isSpam': true },
        { 'aiModeration.needsModeratorReview': true }
      ]
    };

    if (locality) query.locality = locality;

    const messages = await ChatMessage.find(query)
      .populate('sender', 'fullName role verificationStatus')
      .populate('locality', 'name areaCode')
      .populate('reports.reportedBy', 'fullName role')
      .sort({ createdAt: -1 })
      .limit(50);

    res.status(200).json({
      success: true,
      data: { count: messages.length, messages }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/admin/chat/messages/:id
 * Remove inappropriate message and broadcast removal (Part 3)
 */
export const deleteChatMessage = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { reason = 'Removed by moderator for safety violation' } = req.body;
    const reviewer = req.user;

    const message = await ChatMessage.findById(id);
    if (!message) {
      return res.status(404).json({ success: false, message: 'Message not found.' });
    }

    message.isDeleted = true;
    message.deletedBy = reviewer._id;
    message.deletedReason = reason;
    await message.save();

    await AuditLog.create({
      actor: reviewer._id,
      action: 'CHAT_MESSAGE_DELETED',
      resourceType: 'ChatMessage',
      resourceId: message._id,
      metadata: { locality: message.locality, originalText: message.text, reason }
    });

    const io = getIO();
    if (io) {
      io.to(`locality:${message.locality}`).emit('message_deleted', {
        messageId: message._id,
        deletedReason: message.deletedReason
      });
    }

    res.status(200).json({
      success: true,
      message: 'Message removed successfully.',
      data: { messageId: message._id, isDeleted: true }
    });
  } catch (error) {
    next(error);
  }
};

const enrichSosAlertSender = (alertDoc, fallbackName = '') => {
  const doc = alertDoc?.toObject ? alertDoc.toObject() : { ...alertDoc };
  const resolvedName =
    doc.sender?.fullName ||
    doc.senderName ||
    fallbackName ||
    doc.sender?.email ||
    doc.senderEmail ||
    (doc._id ? `Citizen #${String(doc._id).slice(-4)}` : 'Citizen');
  doc.senderName = resolvedName;
  if (!doc.sender || !doc.sender.fullName) {
    doc.sender = {
      ...(doc.sender || {}),
      fullName: resolvedName,
      email: doc.sender?.email || doc.senderEmail || ''
    };
  }
  return doc;
};

/**
 * GET /api/admin/sos
 * Monitor all SOS alerts across localities (Part 4)
 */
export const getSosAlerts = async (req, res, next) => {
  try {
    const { status, locality } = req.query;
    const query = {};

    if (status) query.status = status;
    if (locality) query.locality = locality;

    const alertsRaw = await SosAlert.find(query)
      .populate('sender', 'fullName role verificationStatus email')
      .populate('locality', 'name areaCode')
      .populate('responders.user', 'fullName verificationStatus role')
      .sort({ createdAt: -1 });

    const alerts = alertsRaw.map((a) => enrichSosAlertSender(a));

    res.status(200).json({
      success: true,
      data: { count: alerts.length, alerts }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/admin/sos/:id/conversation
 * Review dedicated SOS emergency conversation and responder trail (Part 5)
 */
export const getSosConversation = async (req, res, next) => {
  try {
    const { id } = req.params;

    const alertRaw = await SosAlert.findById(id)
      .populate('sender', 'fullName role verificationStatus email')
      .populate('locality', 'name areaCode')
      .populate('responders.user', 'fullName verificationStatus role');

    if (!alertRaw) {
      return res.status(404).json({ success: false, message: 'SOS alert not found.' });
    }

    const messages = await SosMessage.find({ sosAlert: alertRaw._id })
      .populate('sender', 'fullName role verificationStatus')
      .sort({ createdAt: 1 });

    const citizenMsg = messages.find((m) => !m.isStaff && m.sender?.fullName);
    const alert = enrichSosAlertSender(alertRaw, citizenMsg?.sender?.fullName || '');

    const auditTrail = await AuditLog.find({
      resourceType: 'SosAlert',
      resourceId: alert._id
    })
      .populate('actor', 'fullName role')
      .sort({ timestamp: 1 });

    res.status(200).json({
      success: true,
      data: {
        alert,
        messages,
        auditTrail
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/admin/police-stations
 * Police station directory with flags (Part 6)
 */
export const getPoliceStations = async (req, res, next) => {
  try {
    const stations = await PoliceStation.find().sort({ name: 1 });

    res.status(200).json({
      success: true,
      data: {
        count: stations.length,
        policeStations: stations,
        stations
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/admin/police-stations/:id
 * Flag police station as outdated or update details (Part 6)
 */
export const updatePoliceStation = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { isFlaggedOutdated, flagReason, phone, address } = req.body;
    const reviewer = req.user;

    const station = await PoliceStation.findById(id);
    if (!station) {
      return res.status(404).json({ success: false, message: 'Police station not found.' });
    }

    if (isFlaggedOutdated !== undefined) {
      station.isFlaggedOutdated = isFlaggedOutdated;
      station.flagReason = flagReason || (isFlaggedOutdated ? 'Flagged by administrator' : null);
      station.flaggedBy = isFlaggedOutdated ? reviewer._id : null;
    }

    if (phone) station.phone = phone;
    if (address) station.address = address;
    station.lastVerifiedDate = new Date();
    await station.save();

    await AuditLog.create({
      actor: reviewer._id,
      action: 'POLICE_STATION_RECORD_UPDATED',
      resourceType: 'PoliceStation',
      resourceId: station._id,
      metadata: { stationName: station.name, isFlaggedOutdated, phone, address }
    });

    res.status(200).json({
      success: true,
      message: 'Police station record updated.',
      data: {
        policeStation: station,
        ...station.toObject(),
        isFlaggedOutdated: station.isFlaggedOutdated
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/admin/police-stations
 * Add verified police station record (Part 6)
 */
export const createPoliceStation = async (req, res, next) => {
  try {
    const { name, city, localityCode, latitude, longitude, address, phone } = req.body;
    const reviewer = req.user;

    if (!name || !latitude || !longitude || !address) {
      return res.status(400).json({
        success: false,
        message: 'Name, latitude, longitude, and address are required.'
      });
    }

    const station = await policeStationService.addStation(
      { name, city, localityCode, latitude, longitude, address, phone },
      reviewer
    );

    res.status(201).json({
      success: true,
      message: 'Police station added successfully.',
      data: {
        policeStation: station,
        ...station.toObject(),
        name: station.name
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/admin/audit-logs
 * Immutable audit logs trail (Part 8)
 */
export const getAuditLogs = async (req, res, next) => {
  try {
    const { action, resourceType, page = 1, limit = 50 } = req.query;
    const query = {};

    if (action) query.action = action;
    if (resourceType) query.resourceType = resourceType;

    const skip = (parseInt(page, 10) - 1) * parseInt(limit, 10);
    const totalCount = await AuditLog.countDocuments(query);

    const logs = await AuditLog.find(query)
      .populate('actor', 'fullName role email')
      .sort({ timestamp: -1 })
      .skip(skip)
      .limit(parseInt(limit, 10));

    res.status(200).json({
      success: true,
      data: {
        logs,
        total: totalCount,
        pagination: {
          totalCount,
          currentPage: parseInt(page, 10),
          totalPages: Math.ceil(totalCount / parseInt(limit, 10))
        }
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/admin/ai/evaluation
 * Benchmarking metrics & synthetic test evaluation (Part 9)
 */
export const getAiEvaluation = async (req, res, next) => {
  try {
    const evaluator = new ModelEvaluator(new LocalHinglishNlpProvider());
    const metrics = await evaluator.evaluate();

    res.status(200).json({
      success: true,
      data: {
        ...metrics,
        accuracy: metrics.summary?.accuracy,
        macroF1: metrics.summary?.macroF1,
        totalSamples: metrics.metadata?.totalSamples,
        isSyntheticDataset: true,
        syntheticDisclaimer: 'DISCLOSURE: Dataset is synthetically authored (250 Hinglish/English/Hindi samples) for CSE final-year testing and benchmark validation. Metrics reflect performance against synthetic baseline.',
        disclaimer: 'DISCLOSURE: Dataset is synthetically authored (250 Hinglish/English/Hindi samples) for CSE final-year testing and benchmark validation. Metrics reflect performance against synthetic baseline.',
        rules: {
          incidentCategories: ['PUBLIC_SAFETY', 'INFRASTRUCTURE', 'HARASSMENT', 'EMERGENCY_RELATED', 'OTHER'],
          severities: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'],
          piiTypesSanitized: ['PHONE', 'EMAIL', 'AADHAAR', 'PAN', 'ADDRESS', 'PINCODE'],
          antiSpamRateLimit: '5 messages per 10-second sliding window',
          emergencyBypass: 'Distress keywords bypass spam filters and are never blocked'
        }
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/admin/reports
 * Complete reports feed with administrative controls
 */
export const getReports = async (req, res, next) => {
  try {
    const { locality, status, severity, category, page = 1, limit = 25 } = req.query;
    const query = {};

    if (locality) query.locality = locality;
    if (status) query.reportStatus = status;
    if (severity) query.severity = severity;
    if (category) query.category = category;

    const skip = (parseInt(page, 10) - 1) * parseInt(limit, 10);
    const totalCount = await Report.countDocuments(query);

    const reports = await Report.find(query)
      .populate('user', 'fullName role verificationStatus')
      .populate('locality', 'name areaCode')
      .populate('reviewedBy', 'fullName role')
      .populate('incidentCluster', 'title approximateLocation')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit, 10));

    res.status(200).json({
      success: true,
      data: {
        reports,
        pagination: {
          totalCount,
          currentPage: parseInt(page, 10),
          totalPages: Math.ceil(totalCount / parseInt(limit, 10))
        }
      }
    });
  } catch (error) {
    next(error);
  }
};

const DEFAULT_ACTION_BY_STATUS = {
  COMMUNITY_VERIFIED: 'Verified by Police / Moderator',
  UNDER_REVIEW: 'Investigation & field review initiated',
  RESOLVED: 'Issue resolved & closed by authority',
  DISMISSED: 'Reviewed and dismissed'
};

/**
 * PATCH /api/admin/reports/:id/status
 * Update report verification status, official action taken & resolution notes
 */
export const updateReportStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { reportStatus, status, actionTaken = '', notes = '' } = req.body;
    let targetStatus = reportStatus || status;
    if (targetStatus === 'VERIFIED') targetStatus = REPORT_STATUS.COMMUNITY_VERIFIED;
    const reviewer = req.user;

    if (!Object.values(REPORT_STATUS).includes(targetStatus)) {
      return res.status(400).json({
        success: false,
        message: `Invalid reportStatus. Must be one of: ${Object.values(REPORT_STATUS).join(', ')}`
      });
    }

    const report = await Report.findById(id);
    if (!report) {
      return res.status(404).json({ success: false, message: 'Report not found.' });
    }

    const previousStatus = report.reportStatus;
    const cleanAction = String(actionTaken || '').trim() || DEFAULT_ACTION_BY_STATUS[targetStatus] || targetStatus;
    const cleanNotes = String(notes || '').trim();

    report.reportStatus = targetStatus;
    report.actionTaken = cleanAction;
    if (cleanNotes) {
      report.resolutionNotes = cleanNotes;
    }
    report.reviewedBy = reviewer._id;
    report.reviewedAt = new Date();
    if (targetStatus === REPORT_STATUS.RESOLVED) {
      report.resolvedAt = new Date();
    }

    if (targetStatus === REPORT_STATUS.COMMUNITY_VERIFIED || targetStatus === REPORT_STATUS.RESOLVED) {
      report.verifiedBy = Array.isArray(report.verifiedBy) ? report.verifiedBy : [];
      if (!report.verifiedBy.some((v) => String(v) === String(reviewer._id))) {
        report.verifiedBy.push(reviewer._id);
      }
      report.verificationCount = report.verifiedBy.length;
    }

    report.actionHistory = Array.isArray(report.actionHistory) ? report.actionHistory : [];
    report.actionHistory.push({
      status: targetStatus,
      actionTaken: cleanAction,
      notes: cleanNotes,
      actorName: reviewer.fullName || reviewer.email || 'Authority',
      actorRole: reviewer.role,
      createdAt: new Date()
    });

    await report.save();

    const populated = await Report.findById(report._id)
      .populate('user', 'fullName role verificationStatus')
      .populate('locality', 'name areaCode')
      .populate('reviewedBy', 'fullName role');

    await AuditLog.create({
      actor: reviewer._id,
      action: 'REPORT_STATUS_UPDATED',
      resourceType: 'Report',
      resourceId: report._id,
      metadata: {
        previousStatus,
        newStatus: targetStatus,
        actionTaken: cleanAction,
        notes: cleanNotes
      }
    });

    try {
      const io = getIO();
      if (io) {
        if (report.locality) {
          io.to(`locality:${report.locality}`).emit('report_status_updated', { report: populated });
        }
        if (report.user) {
          io.to(`user:${report.user}`).emit('report_status_updated', { report: populated });
        }
      }
      const { notificationService } = await import('../services/notification.service.js');
      const statusLabel = targetStatus === 'COMMUNITY_VERIFIED' ? 'VERIFIED' : targetStatus.replace(/_/g, ' ');
      await notificationService.createAndEmit({
        recipient: report.user || null,
        locality: report.user ? null : report.locality,
        actor: reviewer._id,
        type: 'REPORT_UPDATE',
        priority: targetStatus === 'RESOLVED' ? 'HIGH' : 'NORMAL',
        title: `Report ${statusLabel}: ${report.category}`,
        body: `${cleanAction}${cleanNotes ? ` — ${cleanNotes}` : ''}`,
        data: {
          reportId: String(report._id),
          status: targetStatus,
          actionTaken: cleanAction
        }
      });
    } catch (e) {
      // Non-blocking socket/notification broadcast
    }

    res.status(200).json({
      success: true,
      message: `Report status updated to ${targetStatus}.`,
      data: { report: populated }
    });
  } catch (error) {
    next(error);
  }
};
