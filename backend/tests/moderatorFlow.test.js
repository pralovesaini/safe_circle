import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import http from 'http';

import app from '../src/app.js';
import { ENV } from '../src/config/env.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import {
  User,
  Locality,
  Report,
  IncidentCluster,
  ChatMessage,
  Notice,
  SosAlert,
  AuditLog
} from '../src/models/index.js';
import { USER_ROLES } from '../src/constants/roles.js';
import { initSocketServer } from '../src/services/socket.service.js';

describe('SafeCircle Moderator Operations Suite (Prompt 10 Part 3)', () => {
  let mongoServer;
  let server;
  let locality;
  let moderatorUser;
  let moderatorToken;
  let pendingCitizen;
  let sampleReport;
  let spamChatMessage;
  let sampleCluster;
  let sampleSosAlert;

  before(async () => {
    mongoServer = await MongoMemoryServer.create();
    await connectDB(mongoServer.getUri());

    server = http.createServer(app);
    initSocketServer(server);
    await new Promise((resolve) => server.listen(0, resolve));

    locality = await Locality.create({
      name: 'Indiranagar 100ft',
      areaCode: 'INDIRA_100',
      centerLatitude: 12.9784,
      centerLongitude: 77.6408
    });

    moderatorUser = await User.create({
      fullName: 'Anita Moderator',
      email: 'anita.moderator@example.com',
      password: 'ModPassword@123',
      locality: locality._id,
      localityCode: locality.areaCode,
      role: USER_ROLES.MODERATOR,
      verificationStatus: 'VERIFIED'
    });
    moderatorToken = jwt.sign({ id: moderatorUser._id, role: moderatorUser.role }, ENV.JWT_SECRET);

    pendingCitizen = await User.create({
      fullName: 'Kavita Pending',
      email: 'kavita.pending@example.com',
      password: 'CitizenPass@123',
      locality: locality._id,
      localityCode: locality.areaCode,
      role: USER_ROLES.CITIZEN,
      verificationStatus: 'PENDING'
    });

    sampleReport = await Report.create({
      user: pendingCitizen._id,
      locality: locality._id,
      category: 'INFRASTRUCTURE',
      description: 'Major open manhole near corner shop, dangerous at night.',
      sanitizedDescription: 'Major open manhole near corner shop, dangerous at night.',
      latitude: 12.9784,
      longitude: 77.6408,
      reportStatus: 'REPORTED',
      verificationVotes: {
        upvotes: 0,
        downvotes: 0,
        verifiedByModerator: false
      }
    });

    spamChatMessage = await ChatMessage.create({
      locality: locality._id,
      sender: pendingCitizen._id,
      text: 'FREE BITCOIN GIVEAWAY VISIT http://bad-crypto.com',
      aiModeration: {
        isSpam: true,
        spamScore: 0.96,
        reason: 'Crypto promotion link detected'
      },
      reports: [
        {
          reportedBy: moderatorUser._id,
          reason: 'Spam cryptocurrency link'
        }
      ]
    });

    sampleCluster = await IncidentCluster.create({
      title: 'Open Manhole Cluster - Indiranagar',
      category: 'INFRASTRUCTURE',
      locality: locality._id,
      localityCode: locality.areaCode,
      reports: [sampleReport._id],
      reportCount: 1,
      approximateLocation: {
        latitude: 12.9784,
        longitude: 77.6408
      },
      clusterStatus: 'ACTIVE'
    });

    sampleSosAlert = await SosAlert.create({
      sender: pendingCitizen._id,
      locality: locality._id,
      emergencyType: 'PHYSICAL_SAFETY',
      defaultMessage: 'EMERGENCY ALERT: Need urgent assistance',
      status: 'ACTIVE',
      approximateLocation: {
        latitude: 12.9784,
        longitude: 77.6408
      }
    });
  });

  after(async () => {
    await disconnectDB();
    await mongoServer.stop();
    await new Promise((resolve) => server.close(resolve));
  });

  it('1. Moderator reviews pending user verification queue', async () => {
    const res = await request(app)
      .get('/api/admin/users?verificationStatus=PENDING')
      .set('Authorization', `Bearer ${moderatorToken}`);

    assert.strictEqual(res.status, 200);
    assert.ok(res.body.data.users.length >= 1);
    assert.strictEqual(res.body.data.users[0].verificationStatus, 'PENDING');
  });

  it('2. Moderator approves citizen verification request with notes and audit record', async () => {
    const res = await request(app)
      .patch(`/api/admin/users/${pendingCitizen._id}/verify`)
      .set('Authorization', `Bearer ${moderatorToken}`)
      .send({
        verificationStatus: 'VERIFIED',
        notes: 'Identity verified with electricity utility bill proof'
      });

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.data.verificationStatus, 'VERIFIED');

    const audit = await AuditLog.findOne({
      action: 'USER_VERIFICATION_STATUS_UPDATED',
      resourceId: pendingCitizen._id
    });
    assert.ok(audit, 'Audit log entry must be recorded');
  });

  it('3. Moderator views reported and spam chat messages', async () => {
    const res = await request(app)
      .get('/api/admin/chat/reported-messages')
      .set('Authorization', `Bearer ${moderatorToken}`);

    assert.strictEqual(res.status, 200);
    assert.ok(res.body.data.messages.some((m) => m._id === spamChatMessage._id.toString()));
  });

  it('4. Moderator removes spam message from locality group chat', async () => {
    const res = await request(app)
      .delete(`/api/admin/chat/messages/${spamChatMessage._id}`)
      .set('Authorization', `Bearer ${moderatorToken}`)
      .send({ reason: 'Crypto spam violating community terms' });

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);

    const deleted = await ChatMessage.findById(spamChatMessage._id);
    assert.strictEqual(deleted.isDeleted, true);
  });

  it('5. Moderator reviews submitted citizen reports', async () => {
    const res = await request(app)
      .get('/api/admin/reports')
      .set('Authorization', `Bearer ${moderatorToken}`);

    assert.strictEqual(res.status, 200);
    assert.ok(res.body.data.reports.length >= 1);
  });

  it('6. Moderator reviews duplicate incident cluster suggestions', async () => {
    const res = await request(app)
      .get('/api/clusters')
      .set('Authorization', `Bearer ${moderatorToken}`);

    assert.strictEqual(res.status, 200);
    assert.ok(res.body.data.clusters.length >= 1);
  });

  it('7. Moderator updates report status to VERIFIED or RESOLVED', async () => {
    const res = await request(app)
      .patch(`/api/admin/reports/${sampleReport._id}/status`)
      .set('Authorization', `Bearer ${moderatorToken}`)
      .send({
        reportStatus: 'RESOLVED',
        notes: 'Hazard confirmed on site and resolved'
      });

    assert.strictEqual(res.status, 200);
    const updated = await Report.findById(sampleReport._id);
    assert.strictEqual(updated.reportStatus, 'RESOLVED');
  });

  it('8. Moderator broadcasts a safety advisory notice to locality notice board', async () => {
    const res = await request(app)
      .post('/api/notices')
      .set('Authorization', `Bearer ${moderatorToken}`)
      .send({
        title: 'Road Repair Work in Progress',
        content: 'Heavy machinery active near corner shop on 100ft road. Use alternative routes.',
        locality: locality._id,
        isPinned: true
      });

    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.body.success, true);
  });

  it('9. Moderator reviews live SOS emergency alerts according to permissions', async () => {
    const res = await request(app)
      .get('/api/admin/sos')
      .set('Authorization', `Bearer ${moderatorToken}`);

    assert.strictEqual(res.status, 200);
    assert.ok(res.body.data.alerts.length >= 1);
  });

  it('10. Moderator reviews immutable audit logs ledger', async () => {
    const res = await request(app)
      .get('/api/admin/audit-logs')
      .set('Authorization', `Bearer ${moderatorToken}`);

    assert.strictEqual(res.status, 200);
    assert.ok(res.body.data.logs.length >= 1);
  });
});
