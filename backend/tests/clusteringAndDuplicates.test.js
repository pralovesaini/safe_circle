import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import request from 'supertest';

import app from '../src/app.js';
import { ENV } from '../src/config/env.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { User, Locality, Report, IncidentCluster } from '../src/models/index.js';
import { USER_ROLES } from '../src/constants/roles.js';
import { CLUSTER_STATUS, CLUSTER_REVIEW_STATUS, REPORT_CLUSTER_STATUS } from '../src/constants/statusEnums.js';
import { textSimilarityService } from '../src/ai/services/textSimilarity.service.js';
import { clusteringService } from '../src/services/clustering.service.js';

describe('SafeCircle Duplicate Incident Detection & Incident Clustering Suite', () => {
  let mongoServer;
  let localityA;
  let localityB;
  let citizenTokenA;
  let citizenTokenB;
  let moderatorToken;
  let policeToken;
  let citizenUserA;
  let citizenUserB;
  let moderatorUser;
  let policeUser;

  before(async () => {
    mongoServer = await MongoMemoryServer.create();
    await connectDB(mongoServer.getUri());

    // 1. Create Localities
    localityA = await Locality.create({
      name: 'Indiranagar 100ft Road',
      areaCode: 'INDIRA_CLUST_01',
      centerLatitude: 12.9784,
      centerLongitude: 77.6408
    });

    localityB = await Locality.create({
      name: 'Koramangala 5th Block',
      areaCode: 'KORA_CLUST_02',
      centerLatitude: 12.9352,
      centerLongitude: 77.6245
    });

    // 2. Create Users across roles & localities
    citizenUserA = await User.create({
      fullName: 'Rahul Verma',
      email: 'rahul.clust@example.com',
      password: 'SafePassword123!',
      role: USER_ROLES.CITIZEN,
      locality: localityA._id,
      verificationStatus: 'VERIFIED'
    });
    citizenTokenA = jwt.sign({ id: citizenUserA._id, role: citizenUserA.role }, ENV.JWT_SECRET, { expiresIn: '1h' });

    citizenUserB = await User.create({
      fullName: 'Siddharth Rao',
      email: 'sid.clust@example.com',
      password: 'SafePassword123!',
      role: USER_ROLES.CITIZEN,
      locality: localityB._id,
      verificationStatus: 'VERIFIED'
    });
    citizenTokenB = jwt.sign({ id: citizenUserB._id, role: citizenUserB.role }, ENV.JWT_SECRET, { expiresIn: '1h' });

    moderatorUser = await User.create({
      fullName: 'Anita Sen',
      email: 'anita.mod@example.com',
      password: 'SafePassword123!',
      role: USER_ROLES.MODERATOR,
      locality: localityA._id,
      verificationStatus: 'VERIFIED'
    });
    moderatorToken = jwt.sign({ id: moderatorUser._id, role: moderatorUser.role }, ENV.JWT_SECRET, { expiresIn: '1h' });

    policeUser = await User.create({
      fullName: 'Inspector Kulkarni',
      email: 'inspector.clust@example.com',
      password: 'SafePassword123!',
      role: USER_ROLES.POLICE_ADMIN,
      locality: localityA._id,
      verificationStatus: 'VERIFIED'
    });
    policeToken = jwt.sign({ id: policeUser._id, role: policeUser.role }, ENV.JWT_SECRET, { expiresIn: '1h' });
  });

  after(async () => {
    await disconnectDB();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  // ==========================================
  // PART 1: TEXT SIMILARITY ENGINE
  // ==========================================
  describe('1. Multilingual Text Similarity Algorithm', () => {
    it('should compute high similarity for semantically identical incident descriptions in Hinglish/English', () => {
      const text1 = 'Streetlight near 12th cross 100ft road is not working pitch dark';
      const text2 = 'Street light on 100ft road broken and completely dark near 12th cross';

      const score = textSimilarityService.calculateSimilarity(text1, text2);
      assert.ok(score >= 0.50, `Expected score >= 0.50, got ${score}`);
    });

    it('should NOT yield high similarity for reports sharing only single generic words (false positive prevention)', () => {
      const text1 = 'Big water pipeline burst near main road cross';
      const text2 = 'Loud speaker noise music celebration near main road';

      const score = textSimilarityService.calculateSimilarity(text1, text2);
      assert.ok(score < 0.25, `Expected score < 0.25 for false-positive word sharing, got ${score}`);
    });
  });

  // ==========================================
  // PART 2: MULTI-FACTOR DUPLICATE DETECTION
  // ==========================================
  describe('2. Multi-Factor Duplicate Detection', () => {
    it('should identify similar reports in same locality and time as candidate duplicates', () => {
      const report1 = {
        locality: localityA._id,
        category: 'INFRASTRUCTURE',
        latitude: 12.9784,
        longitude: 77.6408,
        createdAt: new Date(),
        sanitizedDescription: 'Dangerous open manhole near 100ft road intersection, two wheelers might crash'
      };

      const report2 = {
        locality: localityA._id,
        category: 'INFRASTRUCTURE',
        latitude: 12.9788, // ~50 meters away
        longitude: 77.6410,
        createdAt: new Date(),
        sanitizedDescription: 'Open manhole on 100ft road corner without cover, heavy hazard for two wheelers'
      };

      const comparison = clusteringService.compareReports(report1, report2);
      assert.strictEqual(comparison.isMatch, true);
      assert.ok(comparison.compositeScore >= 0.60);
      assert.ok(comparison.breakdown.spatialDistanceMeters < 100);
    });

    it('should strictly reject duplicate clustering if reports belong to DIFFERENT localities', () => {
      const reportA = {
        locality: localityA._id,
        category: 'INFRASTRUCTURE',
        latitude: 12.9784,
        longitude: 77.6408,
        createdAt: new Date(),
        sanitizedDescription: 'Dangerous open manhole near road intersection'
      };

      const reportB = {
        locality: localityB._id, // Different locality
        category: 'INFRASTRUCTURE',
        latitude: 12.9352,
        longitude: 77.6245,
        createdAt: new Date(),
        sanitizedDescription: 'Dangerous open manhole near road intersection'
      };

      const comparison = clusteringService.compareReports(reportA, reportB);
      assert.strictEqual(comparison.isMatch, false);
      assert.strictEqual(comparison.compositeScore, 0);
      assert.strictEqual(comparison.breakdown.localityMatch, false);
    });

    it('should reject duplicate clustering if time difference exceeds clustering window (72 hours)', () => {
      const reportOld = {
        locality: localityA._id,
        category: 'INFRASTRUCTURE',
        latitude: 12.9784,
        longitude: 77.6408,
        createdAt: new Date(Date.now() - 100 * 60 * 60 * 1000), // 100 hours ago
        sanitizedDescription: 'Dangerous open manhole near 100ft road'
      };

      const reportNew = {
        locality: localityA._id,
        category: 'INFRASTRUCTURE',
        latitude: 12.9785,
        longitude: 77.6409,
        createdAt: new Date(),
        sanitizedDescription: 'Dangerous open manhole near 100ft road'
      };

      const comparison = clusteringService.compareReports(reportOld, reportNew);
      assert.strictEqual(comparison.isMatch, false);
    });
  });

  // ==========================================
  // PART 3: INCIDENT SUBMISSION & CLUSTERING WORKFLOW
  // ==========================================
  describe('3. Submission & Suggested Incident Clustering Workflow', () => {
    let createdClusterId;
    let report1Id;
    let report2Id;

    it('should create standalone report when no existing similar reports exist', async () => {
      const res = await request(app)
        .post('/api/reports')
        .set('Authorization', `Bearer ${citizenTokenA}`)
        .send({
          description: 'Deep road cavity and collapsed tarmac on 100ft road near CMH junction',
          latitude: 12.9784,
          longitude: 77.6408,
          locality: localityA._id
        });

      assert.strictEqual(res.status, 201);
      report1Id = res.body.data.report._id;
      assert.strictEqual(res.body.data.report.clusterReviewStatus, REPORT_CLUSTER_STATUS.UNASSIGNED);
    });

    it('should automatically form a suggested cluster when a second matching report arrives', async () => {
      const res = await request(app)
        .post('/api/reports')
        .set('Authorization', `Bearer ${citizenTokenA}`)
        .send({
          description: 'Large collapsed tarmac and road cavity near 100ft road CMH junction causing jam',
          latitude: 12.9786,
          longitude: 77.6409,
          locality: localityA._id
        });

      assert.strictEqual(res.status, 201);
      report2Id = res.body.data.report._id;
      const clustering = res.body.data.clustering;

      assert.strictEqual(clustering.clusterCreated, true);
      assert.strictEqual(clustering.status, 'SUGGESTED');
      createdClusterId = clustering.clusterId;

      // Verify the cluster document in database
      const cluster = await IncidentCluster.findById(createdClusterId);
      assert.ok(cluster);
      assert.strictEqual(cluster.reports.length, 1); // Seed report
      assert.strictEqual(cluster.suggestedReports.length, 1); // Second report as suggestion
      assert.strictEqual(cluster.suggestedReports[0].status, 'PENDING');
      assert.strictEqual(cluster.reviewStatus, CLUSTER_REVIEW_STATUS.PENDING_REVIEW);
    });

    it('should attach a third matching report to the existing cluster as a pending suggestion', async () => {
      const res = await request(app)
        .post('/api/reports')
        .set('Authorization', `Bearer ${citizenTokenA}`)
        .send({
          description: 'Severe road cavity and tarmac cave-in near CMH hospital 100ft road',
          latitude: 12.9785,
          longitude: 77.6407,
          locality: localityA._id
        });

      assert.strictEqual(res.status, 201);
      const clustering = res.body.data.clustering;
      assert.strictEqual(clustering.clusterAssociated, true);
      assert.strictEqual(clustering.clusterCreated, false);
      assert.strictEqual(clustering.clusterId.toString(), createdClusterId.toString());

      const cluster = await IncidentCluster.findById(createdClusterId);
      assert.strictEqual(cluster.suggestedReports.length, 2);
    });
  });

  // ==========================================
  // PART 4: CLUSTER APIS & PRIVACY ENFORCEMENT
  // ==========================================
  describe('4. Cluster APIs & Privacy Controls', () => {
    let testCluster;

    before(async () => {
      testCluster = await IncidentCluster.findOne({ locality: localityA._id });
    });

    it('GET /api/clusters: should list clusters with approximate locations and pagination', async () => {
      const res = await request(app)
        .get('/api/clusters')
        .set('Authorization', `Bearer ${citizenTokenA}`);

      assert.strictEqual(res.status, 200);
      assert.ok(res.body.data.clusters.length >= 1);
      const first = res.body.data.clusters[0];
      assert.ok(first.approximateLocation.latitude);
      assert.ok(first.approximateLocation.longitude);
    });

    it('GET /api/clusters: citizen should NOT be allowed to view clusters outside their locality', async () => {
      // Citizen B is in Locality B. They query clusters with ?locality=LocalityA
      const res = await request(app)
        .get(`/api/clusters?locality=${localityA._id}`)
        .set('Authorization', `Bearer ${citizenTokenB}`);

      assert.strictEqual(res.status, 200);
      // Query should be scoped strictly to Citizen B's assigned locality (Locality B)
      for (const cl of res.body.data.clusters) {
        assert.strictEqual(cl.locality._id.toString(), localityB._id.toString());
      }
    });

    it('GET /api/clusters/:id: should retrieve cluster details and protect suggestions from citizens', async () => {
      const res = await request(app)
        .get(`/api/clusters/${testCluster._id}`)
        .set('Authorization', `Bearer ${citizenTokenA}`);

      assert.strictEqual(res.status, 200);
      // Citizens must NOT see internal suggested reports or raw moderator metadata
      assert.strictEqual(res.body.data.cluster.suggestedReports, undefined);
    });

    it('GET /api/clusters/:id/reports: should enforce privacy masking on reporter identities & coordinates', async () => {
      const res = await request(app)
        .get(`/api/clusters/${testCluster._id}/reports`)
        .set('Authorization', `Bearer ${citizenTokenA}`);

      assert.strictEqual(res.status, 200);
      const reports = res.body.data.reports;
      assert.ok(reports.length >= 1);

      for (const r of reports) {
        // Reporter name must be masked
        assert.strictEqual(r.user.fullName, 'Anonymous Citizen');
        // Exact coordinates masked to rounded 2 decimal places
        assert.strictEqual(r.latitude, Math.round(r.latitude * 100) / 100);
        assert.strictEqual(r.longitude, Math.round(r.longitude * 100) / 100);
      }
    });
  });

  // ==========================================
  // PART 5: MODERATOR REVIEW WORKFLOW (CONFIRM & REJECT)
  // ==========================================
  describe('5. Moderator Review Workflow & Status Transition', () => {
    let testCluster;
    let pendingSuggestion;

    before(async () => {
      testCluster = await IncidentCluster.findOne({ locality: localityA._id });
      pendingSuggestion = testCluster.suggestedReports.find((s) => s.status === 'PENDING');
    });

    it('should reject unauthorized review attempt by normal citizen (HTTP 403 Forbidden)', async () => {
      const res = await request(app)
        .post(`/api/clusters/${testCluster._id}/review`)
        .set('Authorization', `Bearer ${citizenTokenA}`)
        .send({
          reportId: pendingSuggestion.report,
          action: 'CONFIRM',
          notes: 'Citizen trying to confirm'
        });

      assert.strictEqual(res.status, 403);
    });

    it('should allow MODERATOR to CONFIRM a suggested report into the cluster', async () => {
      const res = await request(app)
        .post(`/api/clusters/${testCluster._id}/review`)
        .set('Authorization', `Bearer ${moderatorToken}`)
        .send({
          reportId: pendingSuggestion.report,
          action: 'CONFIRM',
          notes: 'Confirmed by moderator after civic field verification.'
        });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.data.action, 'CONFIRMED');

      // Verify Report model updated
      const updatedReport = await Report.findById(pendingSuggestion.report);
      assert.strictEqual(updatedReport.clusterReviewStatus, REPORT_CLUSTER_STATUS.CONFIRMED);
      assert.strictEqual(updatedReport.incidentCluster.toString(), testCluster._id.toString());
      assert.strictEqual(updatedReport.suggestedCluster, null);

      // Verify Cluster model updated
      const updatedCluster = await IncidentCluster.findById(testCluster._id);
      assert.strictEqual(updatedCluster.reportCount, 2);
    });

    it('should allow MODERATOR to REJECT a suggested report from the cluster', async () => {
      const cluster = await IncidentCluster.findById(testCluster._id);
      const secondPending = cluster.suggestedReports.find((s) => s.status === 'PENDING');
      assert.ok(secondPending, 'Must have second pending suggestion');

      const res = await request(app)
        .post(`/api/clusters/${testCluster._id}/review`)
        .set('Authorization', `Bearer ${moderatorToken}`)
        .send({
          reportId: secondPending.report,
          action: 'REJECT',
          notes: 'Unrelated incident; occurred in a different private alley.'
        });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.data.action, 'REJECTED');

      // Verify report dissociated
      const updatedReport = await Report.findById(secondPending.report);
      assert.strictEqual(updatedReport.clusterReviewStatus, REPORT_CLUSTER_STATUS.REJECTED);
      assert.strictEqual(updatedReport.incidentCluster, null);
      assert.strictEqual(updatedReport.suggestedCluster, null);
    });

    it('PATCH /api/clusters/:id/status: should allow MODERATOR to update cluster lifecycle status', async () => {
      const res = await request(app)
        .patch(`/api/clusters/${testCluster._id}/status`)
        .set('Authorization', `Bearer ${moderatorToken}`)
        .send({
          status: CLUSTER_STATUS.INVESTIGATING,
          moderatorNotes: 'Forwarded to Municipal Authority for urgent asphalt filling.'
        });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.data.cluster.clusterStatus, CLUSTER_STATUS.INVESTIGATING);
    });
  });

  // ==========================================
  // PART 6: ADMIN STATS & ANALYTICS
  // ==========================================
  describe('6. Admin & Moderator Analytics (Part 6)', () => {
    it('GET /api/clusters/stats: should provide complete cluster breakdown and counts', async () => {
      const res = await request(app)
        .get('/api/clusters/stats')
        .set('Authorization', `Bearer ${policeToken}`);

      assert.strictEqual(res.status, 200);
      const stats = res.body.data;

      assert.ok(stats.totalClusters >= 1);
      assert.ok(stats.reportsPerCluster.total >= 1);
      assert.ok(typeof stats.reportsPerCluster.average === 'number');
      assert.ok(stats.categoryDistribution);
      assert.ok(stats.statusDistribution);
      assert.ok(stats.reviewStatusDistribution);
      assert.ok(Array.isArray(stats.recentlyUpdatedClusters));
    });
  });
});
