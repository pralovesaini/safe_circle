import { Report, Locality } from '../models/index.js';
import { piiRedactor } from '../ai/services/piiRedactor.service.js';
import { classifierService } from '../ai/services/classifier.service.js';
import { clusteringService } from '../services/clustering.service.js';

export const createReport = async (req, res, next) => {
  try {
    const user = req.user;
    const {
      description,
      category,
      severity = 'MEDIUM',
      latitude,
      longitude,
      isAnonymous = false,
      locality: reportLocality
    } = req.body;

    const targetLocality = reportLocality || user.locality;
    if (!targetLocality) {
      return res.status(400).json({
        success: false,
        message: 'A valid locality is required to submit an incident report.'
      });
    }

    if (!description || description.trim().length < 10) {
      return res.status(400).json({
        success: false,
        message: 'Description must be at least 10 characters.'
      });
    }

    if (latitude === undefined || longitude === undefined) {
      return res.status(400).json({
        success: false,
        message: 'Latitude and longitude coordinates are required.'
      });
    }

    // 1. PART 2: PII Redaction
    const piiResult = piiRedactor.redact(description);

    // 2. PART 1: AI Incident Classification (on sanitized text)
    const aiClassification = await classifierService.classify(piiResult.sanitizedText);

    const report = await Report.create({
      user: user._id,
      locality: targetLocality,
      description,
      sanitizedDescription: piiResult.sanitizedText,
      category: category || aiClassification.category,
      severity: severity || aiClassification.severity,
      latitude: parseFloat(latitude),
      longitude: parseFloat(longitude),
      isAnonymous: !!isAnonymous,
      aiStatus: aiClassification.needsHumanReview ? 'FLAGGED_REVIEW' : 'FLAGGED_CLEAN',
      aiClassification: {
        category: aiClassification.category,
        confidence: aiClassification.confidence,
        severity: aiClassification.severity,
        explanation: aiClassification.explanation,
        needsHumanReview: aiClassification.needsHumanReview,
        evaluatedAt: aiClassification.evaluatedAt
      },
      piiRedaction: {
        hasPii: piiResult.hasPii,
        redactedTypes: piiResult.redactedTypes,
        sanitizedDescription: piiResult.sanitizedText
      }
    });

    // 3. Duplicate Detection & Clustering Workflow
    const clusterResult = await clusteringService.evaluateNewReport(report);

    const populated = await Report.findById(report._id)
      .populate('user', 'fullName role')
      .populate('locality', 'name areaCode')
      .populate('incidentCluster', 'title category approximateLocation clusterStatus')
      .populate('suggestedCluster', 'title category approximateLocation clusterStatus');

    res.status(201).json({
      success: true,
      data: {
        report: populated,
        clustering: clusterResult
      }
    });
  } catch (error) {
    next(error);
  }
};

export const getReports = async (req, res, next) => {
  try {
    const user = req.user;
    const { locality, status, category } = req.query;

    const query = {};
    if (locality) {
      query.locality = locality;
    } else if (user.locality) {
      query.locality = user.locality;
    }

    if (status) query.reportStatus = status;
    if (category) query.category = category;

    const reports = await Report.find(query)
      .populate('user', 'fullName role')
      .populate('locality', 'name areaCode')
      .sort({ createdAt: -1 })
      .limit(100);

    // Apply privacy masking for anonymous reports and public sanitized description
    const isStaff = ['MODERATOR', 'POLICE_ADMIN'].includes(user.role);

    const sanitizedReports = reports.map((r) => {
      const doc = r.toObject();
      if (doc.isAnonymous && doc.user?._id?.toString() !== user._id.toString() && !isStaff) {
        doc.user = { fullName: 'Anonymous Citizen', role: 'CITIZEN' };
      }
      // Public community views see the sanitized description
      if (!isStaff) {
        doc.description = doc.sanitizedDescription || doc.description;
      }
      return doc;
    });

    res.status(200).json({
      success: true,
      data: { reports: sanitizedReports }
    });
  } catch (error) {
    next(error);
  }
};

export const getReportById = async (req, res, next) => {
  try {
    const report = await Report.findById(req.params.id)
      .populate('user', 'fullName role')
      .populate('locality', 'name areaCode');

    if (!report) {
      return res.status(404).json({
        success: false,
        message: 'Report not found.'
      });
    }

    const doc = report.toObject();
    if (doc.isAnonymous && doc.user?._id?.toString() !== req.user._id.toString()) {
      doc.user = { fullName: 'Anonymous Citizen', role: 'CITIZEN' };
    }

    res.status(200).json({
      success: true,
      data: { report: doc }
    });
  } catch (error) {
    next(error);
  }
};

