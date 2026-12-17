import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import { ENV } from '../config/env.js';
import { USER_ROLES } from '../constants/roles.js';
import { AuditLog, KycSubmission, User } from '../models/index.js';
import { uploadKycAsset } from '../services/mediaStorage.service.js';
import { notificationService } from '../services/notification.service.js';
import { getIO } from '../services/socket.service.js';

const MAX_KYC_MEDIA_BYTES = 12 * 1024 * 1024; // 12 MB per uploaded file

const ALLOWED_VIDEO_EXTENSIONS = /\.(mp4|mov|m4v|webm|3gp|mkv)$/i;
const ALLOWED_IMAGE_EXTENSIONS = /\.(jpg|jpeg|png|webp|heic|heif)$/i;

const storage = multer.memoryStorage();

export const kycMediaUpload = multer({
  storage,
  limits: {
    fileSize: MAX_KYC_MEDIA_BYTES
  },
  fileFilter: (req, file, cb) => {
    const mime = String(file.mimetype || '').toLowerCase();
    const name = String(file.originalname || '');

    if (file.fieldname === 'video') {
      if (mime.startsWith('video/') || (mime === 'application/octet-stream' && ALLOWED_VIDEO_EXTENSIONS.test(name))) {
        return cb(null, true);
      }
      return cb(new Error('Only video recordings (MP4, MOV, WebM) are allowed for the KYC video field.'));
    }

    if (file.fieldname === 'documentPhoto') {
      if (mime.startsWith('image/') || (mime === 'application/octet-stream' && ALLOWED_IMAGE_EXTENSIONS.test(name))) {
        return cb(null, true);
      }
      return cb(new Error('Only image files (JPG, PNG, WebP) are allowed for the ID document photo.'));
    }

    return cb(new Error('Unexpected upload field.'));
  }
});

const generateChallengeCode = () => {
  const digits = crypto.randomInt(1000, 9999);
  return `SC-${digits}`;
};

const maskIdNumber = (rawId = '') => {
  const clean = String(rawId).replace(/\s+/g, '').toUpperCase();
  if (clean.length <= 4) return clean;
  const visible = clean.slice(-4);
  const maskedPrefix = 'X'.repeat(Math.max(clean.length - 4, 4));
  return `${maskedPrefix}-${visible}`;
};

/**
 * Middleware allowing Bearer header OR ?token= query param strictly for HTML5 <video> / <img> playback
 */
export const authenticateKycStream = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    const rawToken = authHeader?.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : String(req.query.token || '').trim();

    if (!rawToken) {
      return res.status(401).json({ success: false, message: 'Authentication token required.' });
    }

    const decoded = jwt.verify(rawToken, ENV.JWT_SECRET);
    const userId = decoded.id || decoded.userId;
    const user = await User.findById(userId);
    if (!user || !user.isActive) {
      return res.status(401).json({ success: false, message: 'Account not found or deactivated.' });
    }

    if (![USER_ROLES.POLICE_ADMIN, USER_ROLES.MODERATOR].includes(user.role)) {
      return res.status(403).json({ success: false, message: 'Police Admin or Moderator access required.' });
    }

    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Invalid or expired authentication token.' });
  }
};

/**
 * GET /api/users/kyc/challenge
 * Generate or fetch a live spoken challenge code for Video KYC
 */
export const getKycChallenge = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).populate('locality', 'name areaCode');
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const code = generateChallengeCode();
    user.kycChallengeCode = code;
    await user.save();

    res.status(200).json({
      success: true,
      data: {
        verificationCode: code,
        localityName: user.locality?.name || 'Your Neighborhood',
        fullName: user.fullName
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/users/kyc/status
 * Citizen fetches their own KYC status & latest submission metadata
 */
export const getMyKycStatus = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).populate('locality', 'name areaCode').lean();
    const latestSubmission = await KycSubmission.findOne({ user: req.user._id })
      .sort({ createdAt: -1 })
      .populate('locality', 'name areaCode')
      .populate('reviewedBy', 'fullName role')
      .lean();

    res.status(200).json({
      success: true,
      data: {
        verificationStatus: user?.verificationStatus || 'UNVERIFIED',
        kycStatus: user?.kycStatus || 'NOT_SUBMITTED',
        kycRejectionReason: user?.kycRejectionReason || '',
        kycSubmittedAt: user?.kycSubmittedAt || null,
        latestSubmission: latestSubmission || null
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/users/kyc
 * Multipart upload: Video KYC recording + ID Document photo (Aadhaar/PAN/etc.) + citizen details
 * Uploads video & document photo to Cloudinary or ImageKit when configured (MongoDB Buffer fallback otherwise)
 */
export const submitVideoKyc = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const videoFile = req.files?.video?.[0] || (req.file?.fieldname === 'video' ? req.file : null);
    const documentFile = req.files?.documentPhoto?.[0] || null;

    if (!videoFile || !videoFile.buffer || videoFile.buffer.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'A recorded KYC video is required.'
      });
    }

    if (!documentFile || !documentFile.buffer || documentFile.buffer.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Please upload a photo of your Aadhaar or selected ID document.'
      });
    }

    const { fullName, phone, idType, idNumber, address, verificationCode } = req.body;
    const trimmedName = String(fullName || user.fullName || '').trim();
    const trimmedPhone = String(phone || '').replace(/[^\d+]/g, '').trim();
    const trimmedIdType = String(idType || '').trim().toUpperCase();
    const trimmedIdNumber = String(idNumber || '').trim();
    const trimmedAddress = String(address || '').trim();
    const code = String(verificationCode || user.kycChallengeCode || generateChallengeCode()).trim().toUpperCase();

    if (trimmedName.length < 2) {
      return res.status(400).json({ success: false, message: 'Full legal name is required.' });
    }
    if (!/^(?:\+?91)?[6-9]\d{9}$/.test(trimmedPhone)) {
      return res.status(400).json({ success: false, message: 'Please provide a valid 10-digit Indian mobile number.' });
    }
    const validIdTypes = ['AADHAAR', 'PAN', 'VOTER_ID', 'DRIVING_LICENSE', 'COLLEGE_OR_WORK_ID'];
    if (!validIdTypes.includes(trimmedIdType)) {
      return res.status(400).json({ success: false, message: 'Invalid ID type selected.' });
    }
    if (trimmedIdNumber.length < 4) {
      return res.status(400).json({ success: false, message: 'Please provide at least the last 4 characters or full ID number.' });
    }
    if (trimmedAddress.length < 5) {
      return res.status(400).json({ success: false, message: 'Please provide your residential locality address.' });
    }

    const rawVideoMime = String(videoFile.mimetype || '').toLowerCase();
    const videoMimeType = rawVideoMime.startsWith('video/') ? rawVideoMime : 'video/mp4';

    const rawDocMime = String(documentFile.mimetype || '').toLowerCase();
    const documentPhotoMimeType = rawDocMime.startsWith('image/') ? rawDocMime : 'image/jpeg';

    const stamp = Date.now();
    const [uploadedVideo, uploadedDocument] = await Promise.all([
      uploadKycAsset({
        buffer: videoFile.buffer,
        mimeType: videoMimeType,
        fileName: `kyc_video_${user._id}_${stamp}.mp4`,
        folder: 'safecircle/kyc/videos',
        resourceType: 'video'
      }),
      uploadKycAsset({
        buffer: documentFile.buffer,
        mimeType: documentPhotoMimeType,
        fileName: `kyc_doc_${user._id}_${stamp}.jpg`,
        folder: 'safecircle/kyc/documents',
        resourceType: 'image'
      })
    ]);

    const storageProvider = uploadedVideo.provider;

    const submission = await KycSubmission.create({
      user: user._id,
      locality: user.locality || null,
      fullName: trimmedName,
      phone: trimmedPhone,
      idType: trimmedIdType,
      idNumberMasked: maskIdNumber(trimmedIdNumber),
      address: trimmedAddress,
      verificationCode: code,
      storageProvider,
      videoUrl: uploadedVideo.url,
      videoPublicId: uploadedVideo.publicId,
      videoMimeType,
      videoSizeBytes: videoFile.size || videoFile.buffer.length,
      videoData: uploadedVideo.url ? null : videoFile.buffer,
      documentPhotoUrl: uploadedDocument.url,
      documentPhotoPublicId: uploadedDocument.publicId,
      documentPhotoMimeType,
      documentPhotoSizeBytes: documentFile.size || documentFile.buffer.length,
      documentPhotoData: uploadedDocument.url ? null : documentFile.buffer,
      status: 'PENDING'
    });

    user.fullName = trimmedName;
    user.verificationStatus = 'PENDING';
    user.kycStatus = 'PENDING';
    user.kycRejectionReason = '';
    user.kycSubmittedAt = new Date();
    user.latestKycId = submission._id;
    await user.save();

    await AuditLog.create({
      actor: user._id,
      action: 'KYC_SUBMITTED',
      resourceType: 'KycSubmission',
      resourceId: submission._id,
      metadata: {
        idType: trimmedIdType,
        idNumberMasked: submission.idNumberMasked,
        storageProvider,
        videoSizeBytes: submission.videoSizeBytes,
        documentPhotoSizeBytes: submission.documentPhotoSizeBytes,
        verificationCode: code
      }
    });

    const io = getIO();
    if (io) {
      io.to('staff_sos_monitor').emit('new_kyc_submission', {
        submissionId: submission._id,
        userId: user._id,
        fullName: trimmedName,
        idType: trimmedIdType,
        storageProvider,
        verificationCode: code,
        submittedAt: submission.createdAt
      });
    }

    const safeSubmission = await KycSubmission.findById(submission._id)
      .populate('locality', 'name areaCode');

    res.status(201).json({
      success: true,
      message: 'Video KYC & ID document submitted successfully. Pending Police verification.',
      data: {
        verificationStatus: user.verificationStatus,
        kycStatus: user.kycStatus,
        storageProvider,
        submission: safeSubmission
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/admin/kyc
 * Police / Moderator portal lists Video KYC submissions
 */
export const getAdminKycSubmissions = async (req, res, next) => {
  try {
    const { status = 'PENDING', page = 1, limit = 25 } = req.query;
    const query = {};
    if (status && status !== 'ALL') {
      query.status = status;
    }

    const parsedLimit = Math.min(Math.max(parseInt(limit, 10) || 25, 1), 100);
    const parsedPage = Math.max(parseInt(page, 10) || 1, 1);
    const skip = (parsedPage - 1) * parsedLimit;

    const [submissions, totalCount, pendingCount] = await Promise.all([
      KycSubmission.find(query)
        .populate('user', 'fullName email role verificationStatus kycStatus createdAt')
        .populate('locality', 'name areaCode')
        .populate('reviewedBy', 'fullName role')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parsedLimit)
        .lean(),
      KycSubmission.countDocuments(query),
      KycSubmission.countDocuments({ status: 'PENDING' })
    ]);

    res.status(200).json({
      success: true,
      data: {
        submissions,
        pendingCount,
        pagination: {
          totalCount,
          currentPage: parsedPage,
          totalPages: Math.ceil(totalCount / parsedLimit)
        }
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/admin/kyc/:id/video
 * Redirects to Cloudinary/ImageKit URL OR streams MongoDB video Buffer with HTTP 206 byte-range support
 */
export const streamKycVideo = async (req, res, next) => {
  try {
    const { id } = req.params;
    const submission = await KycSubmission.findById(id).select('+videoData videoUrl videoMimeType videoSizeBytes');

    if (!submission) {
      return res.status(404).json({ success: false, message: 'KYC submission not found.' });
    }

    if (submission.videoUrl && /^https?:\/\//i.test(submission.videoUrl)) {
      return res.redirect(submission.videoUrl);
    }

    if (!submission.videoData) {
      return res.status(404).json({ success: false, message: 'KYC video recording not found.' });
    }

    const videoBuffer = submission.videoData;
    const total = videoBuffer.length;
    const contentType = submission.videoMimeType || 'video/mp4';
    const range = req.headers.range;

    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Accept-Ranges', 'bytes');

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : total - 1;

      if (Number.isNaN(start) || start >= total || end >= total || start > end) {
        return res.status(416).set('Content-Range', `bytes */${total}`).end();
      }

      const chunkSize = end - start + 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': contentType
      });
      return res.end(videoBuffer.subarray(start, end + 1));
    }

    res.writeHead(200, {
      'Content-Length': total,
      'Content-Type': contentType
    });
    return res.end(videoBuffer);
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/admin/kyc/:id/document
 * Redirects to Cloudinary/ImageKit URL OR serves uploaded Aadhaar/ID photo Buffer
 */
export const streamKycDocument = async (req, res, next) => {
  try {
    const { id } = req.params;
    const submission = await KycSubmission.findById(id).select('+documentPhotoData documentPhotoUrl documentPhotoMimeType');

    if (!submission) {
      return res.status(404).json({ success: false, message: 'KYC submission not found.' });
    }

    if (submission.documentPhotoUrl && /^https?:\/\//i.test(submission.documentPhotoUrl)) {
      return res.redirect(submission.documentPhotoUrl);
    }

    if (!submission.documentPhotoData) {
      return res.status(404).json({ success: false, message: 'Uploaded ID document photo not found.' });
    }

    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.writeHead(200, {
      'Content-Length': submission.documentPhotoData.length,
      'Content-Type': submission.documentPhotoMimeType || 'image/jpeg'
    });
    return res.end(submission.documentPhotoData);
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/admin/kyc/:id/review
 * Police Admin / Moderator approves or rejects Video KYC submission
 */
export const reviewKycSubmission = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { decision, notes = '' } = req.body;
    const reviewer = req.user;

    if (!['APPROVED', 'REJECTED'].includes(decision)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid decision. Must be APPROVED or REJECTED.'
      });
    }

    const cleanNotes = String(notes || '').trim();
    if (decision === 'REJECTED' && !cleanNotes) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a clear reason when rejecting a Video KYC submission.'
      });
    }

    const submission = await KycSubmission.findById(id);
    if (!submission) {
      return res.status(404).json({ success: false, message: 'KYC submission not found.' });
    }

    const targetUser = await User.findById(submission.user);
    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'Associated citizen account not found.' });
    }

    const previousVerification = targetUser.verificationStatus;
    submission.status = decision;
    submission.reviewedBy = reviewer._id;
    submission.reviewedAt = new Date();
    submission.reviewNotes = cleanNotes || (decision === 'APPROVED' ? 'Verified by Police KYC Desk' : 'Rejected by Police KYC Desk');
    await submission.save();

    targetUser.verificationStatus = decision === 'APPROVED' ? 'VERIFIED' : 'UNVERIFIED';
    targetUser.kycStatus = decision;
    targetUser.kycRejectionReason = decision === 'REJECTED' ? submission.reviewNotes : '';
    targetUser.latestKycId = submission._id;
    await targetUser.save();

    await AuditLog.create({
      actor: reviewer._id,
      action: 'USER_KYC_REVIEWED',
      resourceType: 'KycSubmission',
      resourceId: submission._id,
      metadata: {
        targetUserId: targetUser._id,
        targetUserEmail: targetUser.email,
        decision,
        previousStatus: previousVerification,
        newStatus: targetUser.verificationStatus,
        notes: submission.reviewNotes
      }
    });

    await notificationService.createAndEmit({
      recipient: targetUser._id,
      locality: targetUser.locality,
      actor: reviewer._id,
      type: 'SYSTEM',
      priority: 'HIGH',
      title: decision === 'APPROVED' ? 'Police Video KYC Approved ✓' : 'Video KYC Needs Re-submission',
      body:
        decision === 'APPROVED'
          ? 'Your identity has been verified by Police. Full community chat, DM, and SOS responder features are now unlocked.'
          : `Your Video KYC was rejected: ${submission.reviewNotes}. Please re-upload your ID & clear video.`,
      data: {
        kycSubmissionId: submission._id.toString(),
        kycStatus: decision,
        verificationStatus: targetUser.verificationStatus
      }
    });

    const io = getIO();
    if (io) {
      io.to(`user:${targetUser._id}`).emit('verification_status_updated', {
        userId: targetUser._id.toString(),
        verificationStatus: targetUser.verificationStatus,
        kycStatus: targetUser.kycStatus,
        kycRejectionReason: targetUser.kycRejectionReason
      });
    }

    const updated = await KycSubmission.findById(submission._id)
      .populate('user', 'fullName email role verificationStatus kycStatus')
      .populate('locality', 'name areaCode')
      .populate('reviewedBy', 'fullName role');

    res.status(200).json({
      success: true,
      message: `Video KYC ${decision.toLowerCase()} successfully.`,
      data: {
        submission: updated,
        verificationStatus: targetUser.verificationStatus,
        kycStatus: targetUser.kycStatus
      }
    });
  } catch (error) {
    next(error);
  }
};
