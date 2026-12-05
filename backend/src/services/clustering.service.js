import { IncidentCluster, Report, AuditLog } from '../models/index.js';
import { textSimilarityService } from '../ai/services/textSimilarity.service.js';
import { CLUSTER_STATUS, CLUSTER_REVIEW_STATUS, REPORT_CLUSTER_STATUS } from '../constants/statusEnums.js';

export class ClusteringService {
  constructor() {
    this.SIMILARITY_THRESHOLD = 0.60;
    this.MIN_TEXT_SIMILARITY = 0.25;
    this.MAX_TIME_WINDOW_HOURS = 72;
    this.MAX_DISTANCE_METERS = 1500;
  }

  /**
   * Calculate Haversine distance in meters between two coordinate pairs
   */
  calculateDistanceMeters(lat1, lon1, lat2, lon2) {
    if (lat1 === undefined || lon1 === undefined || lat2 === undefined || lon2 === undefined) {
      return Infinity;
    }
    const R = 6371e3; // Earth radius in meters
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
   * Spatial proximity score in range [0, 1]
   */
  calculateSpatialScore(distanceMeters) {
    if (distanceMeters <= 100) return 1.0;
    if (distanceMeters >= this.MAX_DISTANCE_METERS) return 0.0;
    // Linear decay between 100m and 1500m
    return Math.max(0, 1 - (distanceMeters - 100) / (this.MAX_DISTANCE_METERS - 100));
  }

  /**
   * Temporal proximity score in range [0, 1]
   */
  calculateTemporalScore(timeDiffHours) {
    if (timeDiffHours <= 6) return 1.0;
    if (timeDiffHours >= this.MAX_TIME_WINDOW_HOURS) return 0.0;
    // Linear decay between 6h and 72h
    return Math.max(0, 1 - (timeDiffHours - 6) / (this.MAX_TIME_WINDOW_HOURS - 6));
  }

  /**
   * Category compatibility score
   */
  calculateCategoryScore(cat1, cat2) {
    if (!cat1 || !cat2) return 0;
    if (cat1 === cat2) return 1.0;

    // Related safety domains
    const relatedPairs = [
      ['PUBLIC_SAFETY', 'HARASSMENT'],
      ['EMERGENCY_RELATED', 'INFRASTRUCTURE'],
      ['PUBLIC_SAFETY', 'EMERGENCY_RELATED']
    ];

    const isRelated = relatedPairs.some(
      ([a, b]) => (cat1 === a && cat2 === b) || (cat1 === b && cat2 === a)
    );

    return isRelated ? 0.5 : 0.0;
  }

  /**
   * Compare two reports using text, category, locality, space, and time
   * @returns {{ isMatch: boolean, compositeScore: number, breakdown: object }}
   */
  compareReports(report1, report2) {
    // 1. Locality Filter: strictly same locality
    const loc1 = report1.locality?._id ? report1.locality._id.toString() : report1.locality?.toString();
    const loc2 = report2.locality?._id ? report2.locality._id.toString() : report2.locality?.toString();

    if (!loc1 || !loc2 || loc1 !== loc2) {
      return {
        isMatch: false,
        compositeScore: 0,
        reason: 'Reports belong to different localities',
        breakdown: { localityMatch: false }
      };
    }

    // 2. Category Check
    const categoryScore = this.calculateCategoryScore(report1.category, report2.category);
    if (categoryScore === 0) {
      return {
        isMatch: false,
        compositeScore: 0,
        reason: 'Incompatible incident categories',
        breakdown: { localityMatch: true, categoryScore: 0 }
      };
    }

    // 3. Time difference check
    const time1 = new Date(report1.createdAt || Date.now()).getTime();
    const time2 = new Date(report2.createdAt || Date.now()).getTime();
    const timeDiffHours = Math.abs(time1 - time2) / (1000 * 60 * 60);

    if (timeDiffHours > this.MAX_TIME_WINDOW_HOURS) {
      return {
        isMatch: false,
        compositeScore: 0,
        reason: 'Time difference exceeds clustering window (72 hours)',
        breakdown: { localityMatch: true, categoryScore, timeDiffHours }
      };
    }

    const temporalScore = this.calculateTemporalScore(timeDiffHours);

    // 4. Geographic proximity
    const distanceMeters = this.calculateDistanceMeters(
      report1.latitude,
      report1.longitude,
      report2.latitude,
      report2.longitude
    );
    const spatialScore = this.calculateSpatialScore(distanceMeters);

    // 5. Text similarity
    const text1 = report1.sanitizedDescription || report1.description || '';
    const text2 = report2.sanitizedDescription || report2.description || '';
    const textScore = textSimilarityService.calculateSimilarity(text1, text2);

    // Guard: Prevent clustering if text has zero meaningful semantic overlap
    if (textScore < this.MIN_TEXT_SIMILARITY) {
      return {
        isMatch: false,
        compositeScore: Math.round(textScore * 100) / 100,
        reason: 'Text descriptions do not have sufficient semantic similarity',
        breakdown: {
          localityMatch: true,
          categoryScore,
          timeDiffHours,
          distanceMeters,
          textScore
        }
      };
    }

    // Composite Weighted Formula
    // Weights: Text: 0.40, Geo: 0.25, Time: 0.20, Category: 0.15
    const compositeScore = (
      textScore * 0.40 +
      spatialScore * 0.25 +
      temporalScore * 0.20 +
      categoryScore * 0.15
    );

    const roundedComposite = Math.round(Math.min(1.0, compositeScore) * 100) / 100;
    const isMatch = roundedComposite >= this.SIMILARITY_THRESHOLD;

    return {
      isMatch,
      compositeScore: roundedComposite,
      breakdown: {
        localityMatch: true,
        textSimilarity: textScore,
        spatialDistanceMeters: Math.round(distanceMeters),
        spatialScore: Math.round(spatialScore * 100) / 100,
        timeDifferenceHours: Math.round(timeDiffHours * 10) / 10,
        temporalScore: Math.round(temporalScore * 100) / 100,
        categoryScore
      }
    };
  }

  /**
   * Evaluate a newly submitted report against existing clusters and reports
   * Suggests cluster match or initiates new candidate cluster for moderator review
   */
  async evaluateNewReport(report) {
    try {
      const localityId = report.locality?._id ? report.locality._id : report.locality;
      const reportTime = new Date(report.createdAt || Date.now());
      const cutoffTime = new Date(reportTime.getTime() - this.MAX_TIME_WINDOW_HOURS * 60 * 60 * 1000);

      // 1. Check existing active clusters in the same locality
      const activeClusters = await IncidentCluster.find({
        locality: localityId,
        clusterStatus: { $in: [CLUSTER_STATUS.ACTIVE, CLUSTER_STATUS.INVESTIGATING] },
        lastReportedAt: { $gte: cutoffTime }
      }).populate('reports');

      let bestClusterMatch = null;
      let highestClusterScore = 0;
      let bestClusterBreakdown = null;

      for (const cluster of activeClusters) {
        // Compare against cluster centroid & confirmed member reports
        const centroidVirtualReport = {
          locality: cluster.locality,
          category: cluster.category,
          latitude: cluster.approximateLocation.latitude,
          longitude: cluster.approximateLocation.longitude,
          createdAt: cluster.lastReportedAt,
          sanitizedDescription: cluster.title
        };

        const centroidComparison = this.compareReports(report, centroidVirtualReport);

        // Also compare against each confirmed report in the cluster
        let maxMemberScore = centroidComparison.compositeScore;
        let memberBreakdown = centroidComparison.breakdown;

        if (cluster.reports && cluster.reports.length > 0) {
          for (const member of cluster.reports) {
            const comp = this.compareReports(report, member);
            if (comp.compositeScore > maxMemberScore) {
              maxMemberScore = comp.compositeScore;
              memberBreakdown = comp.breakdown;
            }
          }
        }

        if (maxMemberScore >= this.SIMILARITY_THRESHOLD && maxMemberScore > highestClusterScore) {
          highestClusterScore = maxMemberScore;
          bestClusterMatch = cluster;
          bestClusterBreakdown = memberBreakdown;
        }
      }

      // If matched an existing cluster, attach as a suggestion
      if (bestClusterMatch) {
        bestClusterMatch.suggestedReports.push({
          report: report._id,
          similarityScore: highestClusterScore,
          breakdown: {
            textSimilarity: bestClusterBreakdown.textSimilarity || 0,
            spatialDistanceMeters: bestClusterBreakdown.spatialDistanceMeters || 0,
            timeDifferenceHours: bestClusterBreakdown.timeDifferenceHours || 0,
            categoryMatch: bestClusterBreakdown.categoryScore > 0
          },
          status: 'PENDING',
          suggestedAt: new Date()
        });

        bestClusterMatch.lastReportedAt = reportTime;
        await bestClusterMatch.save();

        await Report.findByIdAndUpdate(report._id, {
          suggestedCluster: bestClusterMatch._id,
          clusterReviewStatus: REPORT_CLUSTER_STATUS.SUGGESTED,
          clusterSimilarityScore: highestClusterScore
        });

        return {
          clusterCreated: false,
          clusterAssociated: true,
          clusterId: bestClusterMatch._id,
          similarityScore: highestClusterScore,
          status: 'SUGGESTED'
        };
      }

      // 2. If no existing cluster, check for a recent unclustered report in the same locality
      const unclusteredReports = await Report.find({
        locality: localityId,
        _id: { $ne: report._id },
        incidentCluster: null,
        suggestedCluster: null,
        createdAt: { $gte: cutoffTime }
      }).limit(50);

      let bestSeedReport = null;
      let highestSeedScore = 0;
      let bestSeedBreakdown = null;

      for (const candidate of unclusteredReports) {
        const comp = this.compareReports(report, candidate);
        if (comp.isMatch && comp.compositeScore > highestSeedScore) {
          highestSeedScore = comp.compositeScore;
          bestSeedReport = candidate;
          bestSeedBreakdown = comp.breakdown;
        }
      }

      // If a pair of matching unclustered reports is found, create a new candidate cluster
      if (bestSeedReport) {
        const avgLat = Math.round(((report.latitude + bestSeedReport.latitude) / 2) * 1000) / 1000;
        const avgLon = Math.round(((report.longitude + bestSeedReport.longitude) / 2) * 1000) / 1000;

        const newCluster = await IncidentCluster.create({
          locality: localityId,
          category: report.category,
          title: `Incident Cluster: ${report.category.replace(/_/g, ' ')}`,
          approximateLocation: {
            latitude: avgLat,
            longitude: avgLon,
            address: `Near coordinates (${avgLat}, ${avgLon})`
          },
          firstReportedAt: bestSeedReport.createdAt || reportTime,
          lastReportedAt: reportTime,
          reports: [bestSeedReport._id], // Seed report confirmed into cluster
          reportCount: 1,
          clusterStatus: CLUSTER_STATUS.ACTIVE,
          reviewStatus: CLUSTER_REVIEW_STATUS.PENDING_REVIEW,
          suggestedReports: [
            {
              report: report._id,
              similarityScore: highestSeedScore,
              breakdown: {
                textSimilarity: bestSeedBreakdown.textSimilarity || 0,
                spatialDistanceMeters: bestSeedBreakdown.spatialDistanceMeters || 0,
                timeDifferenceHours: bestSeedBreakdown.timeDifferenceHours || 0,
                categoryMatch: bestSeedBreakdown.categoryScore > 0
              },
              status: 'PENDING',
              suggestedAt: new Date()
            }
          ]
        });

        // Update seed report
        await Report.findByIdAndUpdate(bestSeedReport._id, {
          incidentCluster: newCluster._id,
          clusterReviewStatus: REPORT_CLUSTER_STATUS.CONFIRMED
        });

        // Update new report
        await Report.findByIdAndUpdate(report._id, {
          suggestedCluster: newCluster._id,
          clusterReviewStatus: REPORT_CLUSTER_STATUS.SUGGESTED,
          clusterSimilarityScore: highestSeedScore
        });

        return {
          clusterCreated: true,
          clusterAssociated: true,
          clusterId: newCluster._id,
          similarityScore: highestSeedScore,
          status: 'SUGGESTED'
        };
      }

      // Standalone report, no match
      return {
        clusterCreated: false,
        clusterAssociated: false,
        clusterId: null,
        similarityScore: 0,
        status: 'UNASSIGNED'
      };
    } catch (error) {
      console.error('[ClusteringService] Evaluation error:', error);
      return {
        error: error.message,
        clusterCreated: false,
        clusterAssociated: false
      };
    }
  }

  /**
   * Moderator review for suggested report association
   */
  async reviewSuggestion(clusterId, reportId, action, reviewer, notes = '') {
    const cluster = await IncidentCluster.findById(clusterId).populate('reports');
    if (!cluster) {
      throw new Error('Incident cluster not found.');
    }

    const report = await Report.findById(reportId);
    if (!report) {
      throw new Error('Report not found.');
    }

    const suggestionIndex = cluster.suggestedReports.findIndex(
      (s) => s.report.toString() === reportId.toString()
    );

    if (suggestionIndex === -1 && action === 'CONFIRM') {
      // Allow moderator to manually attach any report if desired
      cluster.suggestedReports.push({
        report: report._id,
        similarityScore: 1.0,
        status: 'CONFIRMED',
        reviewedBy: reviewer._id,
        reviewedAt: new Date(),
        reviewNotes: notes
      });
    }

    if (action === 'CONFIRM') {
      if (suggestionIndex !== -1) {
        cluster.suggestedReports[suggestionIndex].status = 'CONFIRMED';
        cluster.suggestedReports[suggestionIndex].reviewedBy = reviewer._id;
        cluster.suggestedReports[suggestionIndex].reviewedAt = new Date();
        cluster.suggestedReports[suggestionIndex].reviewNotes = notes;
      }

      // Add to confirmed reports array if not present
      const alreadyConfirmed = cluster.reports.some(
        (r) => (r._id ? r._id.toString() : r.toString()) === reportId.toString()
      );
      if (!alreadyConfirmed) {
        cluster.reports.push(report._id);
      }

      cluster.reportCount = cluster.reports.length;

      // Recompute approximate centroid location
      const allReports = await Report.find({ _id: { $in: cluster.reports } });
      if (allReports.length > 0) {
        const sumLat = allReports.reduce((acc, r) => acc + r.latitude, 0);
        const sumLon = allReports.reduce((acc, r) => acc + r.longitude, 0);
        cluster.approximateLocation.latitude = Math.round((sumLat / allReports.length) * 1000) / 1000;
        cluster.approximateLocation.longitude = Math.round((sumLon / allReports.length) * 1000) / 1000;
      }

      // Check if all suggestions resolved
      const hasPending = cluster.suggestedReports.some((s) => s.status === 'PENDING');
      if (!hasPending) {
        cluster.reviewStatus = CLUSTER_REVIEW_STATUS.CONFIRMED;
      }

      await cluster.save();

      // Update Report model
      report.incidentCluster = cluster._id;
      report.suggestedCluster = null;
      report.clusterReviewStatus = REPORT_CLUSTER_STATUS.CONFIRMED;
      await report.save();

      // Audit Log
      await AuditLog.create({
        actor: reviewer._id,
        action: 'CLUSTER_REPORT_CONFIRMED',
        resourceType: 'IncidentCluster',
        resourceId: cluster._id,
        metadata: {
          reportId: report._id,
          clusterId: cluster._id,
          reviewerRole: reviewer.role,
          notes
        }
      });

      return {
        success: true,
        cluster,
        report,
        action: 'CONFIRMED'
      };
    } else if (action === 'REJECT') {
      if (suggestionIndex !== -1) {
        cluster.suggestedReports[suggestionIndex].status = 'REJECTED';
        cluster.suggestedReports[suggestionIndex].reviewedBy = reviewer._id;
        cluster.suggestedReports[suggestionIndex].reviewedAt = new Date();
        cluster.suggestedReports[suggestionIndex].reviewNotes = notes;
      }

      // Remove from confirmed reports if previously there
      cluster.reports = cluster.reports.filter(
        (r) => (r._id ? r._id.toString() : r.toString()) !== reportId.toString()
      );
      cluster.reportCount = cluster.reports.length;

      // If cluster has 0 confirmed reports and no pending suggestions, mark as dismissed
      const hasPending = cluster.suggestedReports.some((s) => s.status === 'PENDING');
      if (cluster.reports.length === 0 && !hasPending) {
        cluster.clusterStatus = CLUSTER_STATUS.RESOLVED;
        cluster.reviewStatus = CLUSTER_REVIEW_STATUS.DISMISSED;
      }

      await cluster.save();

      // Update Report model
      report.incidentCluster = null;
      report.suggestedCluster = null;
      report.clusterReviewStatus = REPORT_CLUSTER_STATUS.REJECTED;
      await report.save();

      // Audit Log
      await AuditLog.create({
        actor: reviewer._id,
        action: 'CLUSTER_REPORT_REJECTED',
        resourceType: 'IncidentCluster',
        resourceId: cluster._id,
        metadata: {
          reportId: report._id,
          clusterId: cluster._id,
          reviewerRole: reviewer.role,
          notes
        }
      });

      return {
        success: true,
        cluster,
        report,
        action: 'REJECTED'
      };
    } else {
      throw new Error(`Invalid review action: ${action}. Must be CONFIRM or REJECT.`);
    }
  }

  /**
   * Update cluster lifecycle status
   */
  async updateStatus(clusterId, newStatus, reviewer, moderatorNotes = '') {
    if (!Object.values(CLUSTER_STATUS).includes(newStatus)) {
      throw new Error(`Invalid status: ${newStatus}`);
    }

    const cluster = await IncidentCluster.findById(clusterId);
    if (!cluster) {
      throw new Error('Incident cluster not found.');
    }

    const previousStatus = cluster.clusterStatus;
    cluster.clusterStatus = newStatus;
    if (moderatorNotes) {
      cluster.moderatorNotes = moderatorNotes;
    }
    await cluster.save();

    await AuditLog.create({
      actor: reviewer._id,
      action: 'CLUSTER_STATUS_UPDATED',
      resourceType: 'IncidentCluster',
      resourceId: cluster._id,
      metadata: {
        previousStatus,
        newStatus,
        moderatorNotes
      }
    });

    return cluster;
  }
}

export const clusteringService = new ClusteringService();
export default clusteringService;

