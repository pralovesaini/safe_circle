import { IncidentCluster, Report } from '../models/index.js';
import { clusteringService } from '../services/clustering.service.js';
import { USER_ROLES } from '../constants/roles.js';
import { CLUSTER_STATUS, CLUSTER_REVIEW_STATUS } from '../constants/statusEnums.js';

/**
 * GET /api/clusters
 * List incident clusters with filters, pagination, and locality-based access control
 */
export const getClusters = async (req, res, next) => {
  try {
    const user = req.user;
    const { locality, category, status, reviewStatus, page = 1, limit = 20 } = req.query;

    const isStaff = [USER_ROLES.MODERATOR, USER_ROLES.POLICE_ADMIN].includes(user.role);
    const query = {};

    // Locality access control
    if (!isStaff) {
      if (!user.locality) {
        return res.status(403).json({
          success: false,
          message: 'Citizen must be assigned to a locality to view local incident clusters.'
        });
      }
      query.locality = user.locality;
    } else if (locality) {
      query.locality = locality;
    }

    if (category) query.category = category;
    if (status) query.clusterStatus = status;
    if (reviewStatus) query.reviewStatus = reviewStatus;

    const skip = (parseInt(page, 10) - 1) * parseInt(limit, 10);
    const totalCount = await IncidentCluster.countDocuments(query);

    const clusters = await IncidentCluster.find(query)
      .populate('locality', 'name areaCode')
      .sort({ lastReportedAt: -1 })
      .skip(skip)
      .limit(parseInt(limit, 10));

    res.status(200).json({
      success: true,
      data: {
        clusters,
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
 * GET /api/clusters/stats
 * Administrative metrics and cluster distribution analytics (Part 6)
 */
export const getClusterStats = async (req, res, next) => {
  try {
    const user = req.user;
    const isStaff = [USER_ROLES.MODERATOR, USER_ROLES.POLICE_ADMIN].includes(user.role);

    const filter = {};
    if (!isStaff && user.locality) {
      filter.locality = user.locality;
    }

    const totalClusters = await IncidentCluster.countDocuments(filter);

    // Category distribution
    const categoryAgg = await IncidentCluster.aggregate([
      { $match: filter },
      { $group: { _id: '$category', count: { $sum: 1 } } }
    ]);
    const categoryDistribution = {};
    categoryAgg.forEach((item) => {
      categoryDistribution[item._id] = item.count;
    });

    // Cluster Status distribution
    const statusAgg = await IncidentCluster.aggregate([
      { $match: filter },
      { $group: { _id: '$clusterStatus', count: { $sum: 1 } } }
    ]);
    const statusDistribution = {};
    statusAgg.forEach((item) => {
      statusDistribution[item._id] = item.count;
    });

    // Review Status distribution
    const reviewAgg = await IncidentCluster.aggregate([
      { $match: filter },
      { $group: { _id: '$reviewStatus', count: { $sum: 1 } } }
    ]);
    const reviewStatusDistribution = {};
    reviewAgg.forEach((item) => {
      reviewStatusDistribution[item._id] = item.count;
    });

    // Reports per cluster
    const reportCountAgg = await IncidentCluster.aggregate([
      { $match: filter },
      {
        $group: {
          _id: null,
          avgReportsPerCluster: { $avg: '$reportCount' },
          maxReportsInCluster: { $max: '$reportCount' },
          totalClusteredReports: { $sum: '$reportCount' }
        }
      }
    ]);

    const statsOverview = reportCountAgg[0] || {
      avgReportsPerCluster: 0,
      maxReportsInCluster: 0,
      totalClusteredReports: 0
    };

    // Recently updated clusters
    const recentlyUpdatedClusters = await IncidentCluster.find(filter)
      .populate('locality', 'name areaCode')
      .sort({ updatedAt: -1 })
      .limit(5);

    res.status(200).json({
      success: true,
      data: {
        totalClusters,
        reportsPerCluster: {
          average: Math.round(statsOverview.avgReportsPerCluster * 10) / 10,
          maximum: statsOverview.maxReportsInCluster || 0,
          total: statsOverview.totalClusteredReports || 0
        },
        categoryDistribution,
        statusDistribution,
        reviewStatusDistribution,
        recentlyUpdatedClusters
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/clusters/:id
 * Retrieve details of a specific incident cluster
 */
export const getClusterById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const user = req.user;
    const isStaff = [USER_ROLES.MODERATOR, USER_ROLES.POLICE_ADMIN].includes(user.role);

    const cluster = await IncidentCluster.findById(id)
      .populate('locality', 'name areaCode centerLatitude centerLongitude')
      .populate({
        path: 'suggestedReports.report',
        select: 'description sanitizedDescription category severity latitude longitude createdAt'
      });

    if (!cluster) {
      return res.status(404).json({
        success: false,
        message: 'Incident cluster not found.'
      });
    }

    // Locality access check for citizens
    const clusterLocalityId = cluster.locality?._id
      ? cluster.locality._id.toString()
      : cluster.locality.toString();
    const userLocalityId = user.locality?._id
      ? user.locality._id.toString()
      : user.locality?.toString();

    if (!isStaff && clusterLocalityId !== userLocalityId) {
      return res.status(403).json({
        success: false,
        message: 'Unauthorized: You can only view incident clusters for your assigned locality.'
      });
    }

    const doc = cluster.toObject();

    // Privacy Masking for citizens
    if (!isStaff) {
      // Citizens only see confirmed reports, hide internal moderator suggestions
      delete doc.suggestedReports;
    }

    res.status(200).json({
      success: true,
      data: { cluster: doc }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/clusters/:id/reports
 * Retrieve all reports associated with this cluster with strict privacy guards (Part 5)
 */
export const getClusterReports = async (req, res, next) => {
  try {
    const { id } = req.params;
    const user = req.user;
    const isStaff = [USER_ROLES.MODERATOR, USER_ROLES.POLICE_ADMIN].includes(user.role);

    const cluster = await IncidentCluster.findById(id);
    if (!cluster) {
      return res.status(404).json({
        success: false,
        message: 'Incident cluster not found.'
      });
    }

    const clusterLocalityId = cluster.locality?.toString();
    const userLocalityId = user.locality?._id
      ? user.locality._id.toString()
      : user.locality?.toString();

    if (!isStaff && clusterLocalityId !== userLocalityId) {
      return res.status(403).json({
        success: false,
        message: 'Unauthorized: You can only view reports in your assigned locality.'
      });
    }

    // Query confirmed reports
    const confirmedReports = await Report.find({ incidentCluster: cluster._id })
      .populate('user', 'fullName role')
      .populate('locality', 'name areaCode')
      .sort({ createdAt: -1 });

    // Privacy Masking Pipeline
    const sanitizedConfirmed = confirmedReports.map((r) => {
      const doc = r.toObject();
      if (!isStaff) {
        // 1. Mask reporter user identity publicly
        doc.user = { fullName: 'Anonymous Citizen', role: 'CITIZEN' };
        // 2. Protect sensitive description: expose sanitized version
        doc.description = doc.sanitizedDescription || doc.description;
        // 3. Mask exact coordinates to approximate coordinates (2 decimal places ~1km)
        doc.latitude = Math.round(doc.latitude * 100) / 100;
        doc.longitude = Math.round(doc.longitude * 100) / 100;
      }
      return doc;
    });

    let suggestions = [];
    if (isStaff) {
      // Staff can view suggested reports pending review
      const pendingReportIds = cluster.suggestedReports
        .filter((s) => s.status === 'PENDING')
        .map((s) => s.report);

      suggestions = await Report.find({ _id: { $in: pendingReportIds } })
        .populate('user', 'fullName role')
        .populate('locality', 'name areaCode');
    }

    res.status(200).json({
      success: true,
      data: {
        clusterId: cluster._id,
        category: cluster.category,
        approximateLocation: cluster.approximateLocation,
        reportCount: sanitizedConfirmed.length,
        reports: sanitizedConfirmed,
        pendingSuggestions: isStaff ? suggestions : undefined
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/clusters/:id/review
 * Moderator confirms or rejects a report association in the cluster
 */
export const reviewClusterReport = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { reportId, action, notes } = req.body;
    const reviewer = req.user;

    if (!reportId) {
      return res.status(400).json({
        success: false,
        message: 'reportId is required.'
      });
    }

    if (!['CONFIRM', 'REJECT'].includes(action)) {
      return res.status(400).json({
        success: false,
        message: 'Action must be CONFIRM or REJECT.'
      });
    }

    const result = await clusteringService.reviewSuggestion(
      id,
      reportId,
      action,
      reviewer,
      notes
    );

    res.status(200).json({
      success: true,
      message: `Report association successfully ${action === 'CONFIRM' ? 'confirmed' : 'rejected'}.`,
      data: result
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/clusters/:id/status
 * Moderator updates cluster lifecycle status (ACTIVE, INVESTIGATING, RESOLVED)
 */
export const updateClusterStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status, moderatorNotes } = req.body;
    const reviewer = req.user;

    if (!status || !Object.values(CLUSTER_STATUS).includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Status is required and must be one of: ${Object.values(CLUSTER_STATUS).join(', ')}`
      });
    }

    const updatedCluster = await clusteringService.updateStatus(
      id,
      status,
      reviewer,
      moderatorNotes
    );

    res.status(200).json({
      success: true,
      message: `Cluster status updated to ${status}.`,
      data: { cluster: updatedCluster }
    });
  } catch (error) {
    next(error);
  }
};

