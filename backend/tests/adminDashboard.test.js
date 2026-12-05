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
  SosAlert,
  SosMessage,
  AuditLog,
  PoliceStation
} from '../src/models/index.js';
import { USER_ROLES } from '../src/constants/roles.js';
import { initSocketServer } from '../src/services/socket.service.js';

describe('SafeCircle Admin Dashboard, Chat Moderation, SOS Monitoring & Police Directory Suite', () => {
  let mongoServer;
  let server;
  let locality;
  let citizenUser;
  let citizenToken;
  let moderatorUser;
  let moderatorToken;
  let policeAdminUser;
  let policeAdminToken;
  let targetUser;

  before(async () => {
    mongoServer = await MongoMemoryServer.create();
    await connectDB(mongoServer.getUri());

    server = http.createServer(app);
    initSocketServer(server);
    await new Promise((resolve) => server.listen(0, resolve));

    // Create Locality
    locality = await Locality.create({
      name: 'South Extension Part II',
      areaCode: 'DELHI_SE2',
      centerLatitude: 28.5684,
      centerLongitude: 77.2215
    });

    // Create Citizen User
    citizenUser = await User.create({
      fullName: 'Citizen Rohan',
      email: 'rohan.citizen@example.com',
      password: 'password123',
      locality: locality._id,
      localityCode: locality.areaCode,
      role: USER_ROLES.CITIZEN,
      verificationStatus: 'VERIFIED'
    });
    citizenToken = jwt.sign({ id: citizenUser._id, role: citizenUser.role }, ENV.JWT_SECRET);

    // Create Target User for Verification Review
    targetUser = await User.create({
      fullName: 'Unverified Priya',
      email: 'priya.pending@example.com',
      password: 'password123',
      locality: locality._id,
      localityCode: locality.areaCode,
      role: USER_ROLES.CITIZEN,
      verificationStatus: 'PENDING'
    });

    // Create Moderator User
    moderatorUser = await User.create({
      fullName: 'Moderator Anita',
      email: 'anita.mod@example.com',
      password: 'password123',
      locality: locality._id,
      localityCode: locality.areaCode,
      role: USER_ROLES.MODERATOR,
      verificationStatus: 'VERIFIED'
    });
    moderatorToken = jwt.sign({ id: moderatorUser._id, role: moderatorUser.role }, ENV.JWT_SECRET);

    // Create Police Admin User
    policeAdminUser = await User.create({
      fullName: 'Inspector Vikram',
      email: 'vikram.police@example.com',
      password: 'password123',
      locality: locality._id,
      localityCode: locality.areaCode,
      role: USER_ROLES.POLICE_ADMIN,
      badgeNumber: 'DL-9941',
      verificationStatus: 'VERIFIED'
    });
    policeAdminToken = jwt.sign({ id: policeAdminUser._id, role: policeAdminUser.role }, ENV.JWT_SECRET);
  });

  after(async () => {
    await disconnectDB();
    await mongoServer.stop();
    await new Promise((resolve) => server.close(resolve));
  });

  // 1. Role-based access control tests
  describe('RBAC Security & Route Protection', () => {
    it('rejects unauthenticated requests with 401', async () => {
      const res = await request(app).get('/api/admin/overview');
      assert.strictEqual(res.status, 401);
    });

    it('rejects ordinary CITIZEN users with 403 Forbidden', async () => {
      const res = await request(app)
        .get('/api/admin/overview')
        .set('Authorization', `Bearer ${citizenToken}`);
      assert.strictEqual(res.status, 403);
      assert.match(res.body.message || '', /Forbidden|Access denied/i);
    });

    it('permits authorized MODERATOR users to access overview', async () => {
      const res = await request(app)
        .get('/api/admin/overview')
        .set('Authorization', `Bearer ${moderatorToken}`);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.ok(res.body.data.counts);
    });

    it('permits authorized POLICE_ADMIN users to access overview', async () => {
      const res = await request(app)
        .get('/api/admin/overview')
        .set('Authorization', `Bearer ${policeAdminToken}`);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
    });
  });

  // 2. User Verification & Audit Logging
  describe('User Verification & Audit Trail', () => {
    it('retrieves user list with verification status filter', async () => {
      const res = await request(app)
        .get('/api/admin/users?verificationStatus=PENDING')
        .set('Authorization', `Bearer ${moderatorToken}`);
      assert.strictEqual(res.status, 200);
      assert.ok(res.body.data.users.length >= 1);
      assert.strictEqual(res.body.data.users[0].verificationStatus, 'PENDING');
    });

    it('allows moderator to verify user and writes immutable AuditLog', async () => {
      const res = await request(app)
        .patch(`/api/admin/users/${targetUser._id}/verify`)
        .set('Authorization', `Bearer ${moderatorToken}`)
        .send({
          verificationStatus: 'VERIFIED',
          notes: 'Address proof and national ID verified'
        });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.verificationStatus, 'VERIFIED');

      // Check DB update
      const updated = await User.findById(targetUser._id);
      assert.strictEqual(updated.verificationStatus, 'VERIFIED');

      // Check Audit Log entry
      const audit = await AuditLog.findOne({
        action: 'USER_VERIFICATION_STATUS_UPDATED',
        resourceId: targetUser._id
      });
      assert.ok(audit, 'Audit log must be recorded');
      assert.strictEqual(audit.actor.toString(), moderatorUser._id.toString());
      assert.strictEqual(audit.metadata.newStatus, 'VERIFIED');
    });

    it('allows moderator to temporarily restrict messaging for a user', async () => {
      const res = await request(app)
        .patch(`/api/admin/users/${targetUser._id}/restrict`)
        .set('Authorization', `Bearer ${moderatorToken}`)
        .send({
          durationMinutes: 120,
          reason: 'Excessive spam reports in locality chat'
        });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.ok(res.body.data.messagingRestrictedUntil);

      // Verify Audit Log
      const audit = await AuditLog.findOne({
        action: 'USER_MESSAGING_RESTRICTED',
        resourceId: targetUser._id
      });
      assert.ok(audit, 'Audit log for restriction must exist');
      assert.strictEqual(audit.metadata.durationMinutes, 120);
    });
  });

  // 3. Locality Chat Moderation
  describe('Group Chat Moderation', () => {
    let spamMsg;

    before(async () => {
      spamMsg = await ChatMessage.create({
        locality: locality._id,
        sender: targetUser._id,
        text: 'CLICK HERE TO WIN 100000 RUPEES http://scam.example.com',
        aiModeration: {
          isSpam: true,
          spamScore: 0.95,
          reason: 'Unwanted promotional link and URL detected'
        },
        reports: [
          {
            reportedBy: citizenUser._id,
            reason: 'Malicious promotional spam link'
          }
        ],
        isDeleted: false
      });
    });

    it('retrieves reported/flagged chat messages', async () => {
      const res = await request(app)
        .get('/api/admin/chat/reported-messages')
        .set('Authorization', `Bearer ${moderatorToken}`);

      assert.strictEqual(res.status, 200);
      assert.ok(res.body.data.messages.some((m) => m._id === spamMsg._id.toString()));
    });

    it('allows moderator to delete inappropriate chat message with audit trail', async () => {
      const res = await request(app)
        .delete(`/api/admin/chat/messages/${spamMsg._id}`)
        .set('Authorization', `Bearer ${moderatorToken}`)
        .send({ reason: 'Malicious link spam' });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);

      // Check soft delete status in DB
      const deleted = await ChatMessage.findById(spamMsg._id);
      assert.strictEqual(deleted.isDeleted, true);

      // Verify Audit Log
      const audit = await AuditLog.findOne({
        action: 'CHAT_MESSAGE_DELETED',
        resourceId: spamMsg._id
      });
      assert.ok(audit, 'Audit log for message deletion must be created');
      assert.match(audit.metadata.reason, /Malicious link spam/);
    });
  });

  // 4. SOS Monitoring & Emergency Conversations
  describe('SOS Monitoring & Emergency Conversations', () => {
    let sosAlert;
    let sosMsg;

    before(async () => {
      sosAlert = await SosAlert.create({
        sender: citizenUser._id,
        locality: locality._id,
        emergencyType: 'PHYSICAL_SAFETY',
        defaultMessage: 'EMERGENCY ALERT: Need medical assistance in South Extension.',
        status: 'ACTIVE',
        approximateLocation: {
          latitude: 28.5684,
          longitude: 77.2215,
          address: 'South Extension Part II'
        },
        responders: [
          {
            user: moderatorUser._id,
            status: 'ACKNOWLEDGED'
          }
        ]
      });

      sosMsg = await SosMessage.create({
        sosAlert: sosAlert._id,
        sender: moderatorUser._id,
        text: 'First aid team dispatched, hold on.',
        messageType: 'STANDARD'
      });
    });

    it('monitors all SOS alerts via admin endpoint', async () => {
      const res = await request(app)
        .get('/api/admin/sos')
        .set('Authorization', `Bearer ${policeAdminToken}`);

      assert.strictEqual(res.status, 200);
      assert.ok(res.body.data.alerts.length >= 1);
      const found = res.body.data.alerts.find((a) => a._id === sosAlert._id.toString());
      assert.ok(found);
      assert.strictEqual(found.emergencyType, 'PHYSICAL_SAFETY');
    });

    it('retrieves dedicated emergency conversation messages and responder list', async () => {
      const res = await request(app)
        .get(`/api/admin/sos/${sosAlert._id}/conversation`)
        .set('Authorization', `Bearer ${policeAdminToken}`);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.ok(res.body.data.alert);
      assert.ok(res.body.data.messages.length >= 1);
      assert.strictEqual(res.body.data.messages[0].text, 'First aid team dispatched, hold on.');
    });
  });

  // 5. Police Station Directory Management
  describe('Police Station Directory & Outdated Flagging', () => {
    let stationId;

    it('seeds and returns police stations', async () => {
      const res = await request(app)
        .get('/api/admin/police-stations')
        .set('Authorization', `Bearer ${policeAdminToken}`);

      assert.strictEqual(res.status, 200);
      assert.ok(res.body.data.policeStations.length >= 1);
      stationId = res.body.data.policeStations[0]._id;
    });

    it('allows police admin to flag a police station record as outdated with audit logging', async () => {
      const res = await request(app)
        .patch(`/api/admin/police-stations/${stationId}`)
        .set('Authorization', `Bearer ${policeAdminToken}`)
        .send({
          isFlaggedOutdated: true,
          flagReason: 'Duty officer phone line changed to 011-26852222'
        });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.isFlaggedOutdated, true);

      // Verify Audit Log
      const audit = await AuditLog.findOne({
        action: 'POLICE_STATION_RECORD_UPDATED'
      });
      assert.ok(audit, 'Audit log for police station flag update must exist');
      assert.strictEqual(audit.resourceId.toString(), stationId.toString());
    });

    it('allows police admin to create a new verified police station record', async () => {
      const res = await request(app)
        .post('/api/admin/police-stations')
        .set('Authorization', `Bearer ${policeAdminToken}`)
        .send({
          name: 'Hauz Khas Police Station',
          city: 'South Delhi',
          localityCode: 'DELHI_HAUZ_KHAS',
          address: 'Aurobindo Marg, Hauz Khas, New Delhi, Delhi 110016',
          phone: '011-26563333',
          latitude: 28.5494,
          longitude: 77.2001
        });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.name, 'Hauz Khas Police Station');

      // Verify Audit Log
      const audit = await AuditLog.findOne({
        action: 'POLICE_STATION_CREATED',
        'metadata.name': 'Hauz Khas Police Station'
      });
      assert.ok(audit, 'Audit log for police station creation must exist');
    });
  });

  // 6. Audit Logs Endpoint
  describe('Audit Logs Ledger Retrieval', () => {
    it('retrieves paginated audit logs', async () => {
      const res = await request(app)
        .get('/api/admin/audit-logs')
        .set('Authorization', `Bearer ${moderatorToken}`);

      assert.strictEqual(res.status, 200);
      assert.ok(res.body.data.logs.length >= 1);
      assert.ok(res.body.data.total >= 1);
    });
  });

  // 7. AI Evaluation Endpoint & Synthetic Disclaimer
  describe('AI Evaluation & Synthetic Benchmark', () => {
    it('evaluates model performance and explicitly includes synthetic dataset disclosure', async () => {
      const res = await request(app)
        .get('/api/admin/ai/evaluation')
        .set('Authorization', `Bearer ${moderatorToken}`);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.ok(res.body.data.accuracy > 0.8, 'Accuracy should be > 80%');
      assert.ok(res.body.data.macroF1 > 0.8, 'Macro F1 should be > 0.8');
      assert.ok(res.body.data.confusionMatrix);
      assert.strictEqual(res.body.data.isSyntheticDataset, true);
      assert.match(res.body.data.syntheticDisclaimer, /synthetic/i);
    });
  });
});
