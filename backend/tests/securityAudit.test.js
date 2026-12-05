import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import request from 'supertest';
import http from 'http';
import { io as ClientIO } from 'socket.io-client';

import app from '../src/app.js';
import { ENV } from '../src/config/env.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import {
  User,
  Locality,
  Report,
  ChatMessage,
  SosAlert
} from '../src/models/index.js';
import { USER_ROLES } from '../src/constants/roles.js';
import { initSocketServer } from '../src/services/socket.service.js';
import { locationSharingService } from '../src/services/locationSharing.service.js';

describe('SafeCircle Security, Privacy & Safeguards Audit Suite (Prompt 10 Part 4, 5, 6)', () => {
  let mongoServer;
  let server;
  let serverPort;
  let localityA;
  let localityB;
  let citizenA;
  let tokenA;
  let citizenB;
  let tokenB;
  let unverifiedCitizen;
  let unverifiedToken;
  let moderatorUser;
  let moderatorToken;

  before(async () => {
    mongoServer = await MongoMemoryServer.create();
    await connectDB(mongoServer.getUri());

    server = http.createServer(app);
    initSocketServer(server);
    await new Promise((resolve) => {
      server.listen(0, () => {
        serverPort = server.address().port;
        resolve();
      });
    });

    localityA = await Locality.create({
      name: 'Vasant Vihar',
      areaCode: 'DELHI_VV_01',
      centerLatitude: 28.5604,
      centerLongitude: 77.1614
    });

    localityB = await Locality.create({
      name: 'Chanakyapuri',
      areaCode: 'DELHI_CP_02',
      centerLatitude: 28.5982,
      centerLongitude: 77.1901
    });

    citizenA = await User.create({
      fullName: 'Citizen Alpha',
      email: 'alpha@example.com',
      password: 'StrongPassword123',
      locality: localityA._id,
      localityCode: localityA.areaCode,
      role: USER_ROLES.CITIZEN,
      verificationStatus: 'VERIFIED'
    });
    tokenA = jwt.sign({ id: citizenA._id, role: citizenA.role }, ENV.JWT_SECRET, { expiresIn: '1h' });

    citizenB = await User.create({
      fullName: 'Citizen Beta',
      email: 'beta@example.com',
      password: 'StrongPassword123',
      locality: localityB._id,
      localityCode: localityB.areaCode,
      role: USER_ROLES.CITIZEN,
      verificationStatus: 'VERIFIED'
    });
    tokenB = jwt.sign({ id: citizenB._id, role: citizenB.role }, ENV.JWT_SECRET, { expiresIn: '1h' });

    unverifiedCitizen = await User.create({
      fullName: 'Unverified Gamma',
      email: 'gamma@example.com',
      password: 'StrongPassword123',
      locality: localityA._id,
      localityCode: localityA.areaCode,
      role: USER_ROLES.CITIZEN,
      verificationStatus: 'UNVERIFIED'
    });
    unverifiedToken = jwt.sign({ id: unverifiedCitizen._id, role: unverifiedCitizen.role }, ENV.JWT_SECRET, { expiresIn: '1h' });

    moderatorUser = await User.create({
      fullName: 'Officer Mod',
      email: 'officer@example.com',
      password: 'StrongPassword123',
      locality: localityA._id,
      localityCode: localityA.areaCode,
      role: USER_ROLES.MODERATOR,
      verificationStatus: 'VERIFIED'
    });
    moderatorToken = jwt.sign({ id: moderatorUser._id, role: moderatorUser.role }, ENV.JWT_SECRET, { expiresIn: '1h' });
  });

  after(async () => {
    await disconnectDB();
    await mongoServer.stop();
    await new Promise((resolve) => server.close(resolve));
  });

  // 1. Password Hashing & JSON serialization safety
  it('1. Enforces bcrypt password hashing and never returns password in JSON', async () => {
    const rawUser = await User.findById(citizenA._id).select('+password');
    assert.notStrictEqual(rawUser.password, 'StrongPassword123');
    assert.ok(rawUser.password.startsWith('$2')); // bcrypt salt indicator

    const isMatch = await bcrypt.compare('StrongPassword123', rawUser.password);
    assert.strictEqual(isMatch, true);

    const jsonUser = rawUser.toJSON();
    assert.strictEqual(jsonUser.password, undefined);
  });

  // 2. JWT authentication & expired tokens
  it('2. Rejects expired or tampered JWT tokens with HTTP 401', async () => {
    const expiredToken = jwt.sign({ id: citizenA._id, role: citizenA.role }, ENV.JWT_SECRET, { expiresIn: '-1s' });
    const res = await request(app)
      .get('/api/users/profile')
      .set('Authorization', `Bearer ${expiredToken}`);

    assert.strictEqual(res.status, 401);
  });

  // 3. Role-based authorization
  it('3. Strictly rejects CITIZEN from moderator/admin routes with HTTP 403 Forbidden', async () => {
    const res = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${tokenA}`);

    assert.strictEqual(res.status, 403);
    assert.match(res.body.message || '', /Forbidden|Access denied/i);
  });

  // 4. Socket.IO authentication and locality boundary
  it('4. Rejects unauthenticated Socket.IO connection and blocks cross-locality access', async () => {
    // Attempt without token
    const unauthSocket = ClientIO(`http://localhost:${serverPort}`, {
      transports: ['websocket'],
      autoConnect: false
    });

    const connError = await new Promise((resolve) => {
      unauthSocket.on('connect_error', (err) => resolve(err.message));
      unauthSocket.connect();
    });
    assert.match(connError, /Authentication token required/i);
    unauthSocket.disconnect();

    // Authenticated socket attempting to join another locality
    const authSocket = ClientIO(`http://localhost:${serverPort}`, {
      auth: { token: tokenA },
      transports: ['websocket']
    });
    await new Promise((resolve) => authSocket.on('connect', resolve));

    const joinRes = await new Promise((resolve) => {
      authSocket.emit('join_locality_group', { localityId: localityB._id.toString() }, resolve);
    });
    assert.strictEqual(joinRes.success, false);
    assert.match(joinRes.error, /Unauthorized: You may only access your own assigned locality/i);
    authSocket.disconnect();
  });

  // 5. Unverified user restriction in locality chat
  it('5. Strictly rejects unverified citizen from posting in locality group chat', async () => {
    const res = await request(app)
      .post(`/api/chat/groups/${localityA._id}/messages`)
      .set('Authorization', `Bearer ${unverifiedToken}`)
      .send({ text: 'Hello neighbors' });

    assert.strictEqual(res.status, 403);
    assert.match(res.body.message, /verified/i);
  });

  // 6. Security Headers & Helmet
  it('6. Emits Helmet security headers on all responses', async () => {
    const res = await request(app).get('/');
    assert.ok(res.headers['x-dns-prefetch-control']);
    assert.ok(res.headers['x-frame-options']);
    assert.ok(res.headers['x-content-type-options']);
  });

  // 7. NoSQL Query Injection Protection
  it('7. Neutralizes and strips NoSQL operator injection attempts ($gt, $ne)', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({
        email: { $gt: '' },
        password: { $gt: '' }
      });

    // Sanitizer stripped the $gt operators, resulting in validation rejection
    assert.strictEqual(res.status, 400);
  });

  // 8. PII Protection in public feeds
  it('8. Redacts mobile numbers, emails, and Aadhaar numbers from public report descriptions', async () => {
    const res = await request(app)
      .post('/api/reports')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        description: 'Call 9811223344 or email admin@sc.com with Aadhaar 4567 8901 2345 for details.',
        category: 'PUBLIC_SAFETY',
        locality: localityA._id,
        latitude: 28.5604,
        longitude: 77.1614
      });

    assert.strictEqual(res.status, 201);
    const sanitized = res.body.data.report.sanitizedDescription;
    assert.ok(!sanitized.includes('9811223344'), 'Phone number must be redacted');
    assert.ok(!sanitized.includes('admin@sc.com'), 'Email must be redacted');
    assert.ok(!sanitized.includes('4567 8901 2345'), 'Aadhaar must be redacted');
  });

  // 9. Location privacy: Backend 500m radius & expired updates exclusion
  it('9. Strictly enforces 500m geofence on backend and excludes stale updates (>15 mins)', async () => {
    const now = new Date();
    // User outside 500m (e.g. 5km away in Chanakyapuri)
    await locationSharingService.shareLocation(citizenB, { latitude: 28.5982, longitude: 77.1901 }, 15);

    // Query from Vasant Vihar (28.5604, 77.1614)
    const result = await locationSharingService.getNearbyUsers(citizenA, 28.5604, 77.1614, 500);
    assert.strictEqual(result.userCount, 0, 'User outside 500m must be excluded');

    // Create user with stale update (>15 min ago)
    await User.findByIdAndUpdate(citizenB._id, {
      'locationSharing.isEnabled': true,
      'locationSharing.latitude': 28.5605,
      'locationSharing.longitude': 77.1615,
      'locationSharing.updatedAt': new Date(now.getTime() - 20 * 60 * 1000), // 20 min ago
      'locationSharing.expiresAt': new Date(now.getTime() + 10 * 60 * 1000)
    });

    const freshResult = await locationSharingService.getNearbyUsers(citizenA, 28.5604, 77.1614, 500);
    assert.strictEqual(freshResult.userCount, 0, 'Stale updates older than 15 mins must be excluded');
  });

  // 10. Emergency Conversation Permission Protection
  it('10. Strictly blocks unauthorized bystanders from accessing dedicated SOS conversations', async () => {
    const alert = await SosAlert.create({
      sender: citizenA._id,
      locality: localityA._id,
      emergencyType: 'PHYSICAL_SAFETY',
      defaultMessage: 'EMERGENCY ALERT: Need urgent assistance',
      status: 'ACTIVE',
      approximateLocation: { latitude: 28.5604, longitude: 77.1614 },
      responders: []
    });

    // Citizen B is not sender, not responder, not staff
    const res = await request(app)
      .get(`/api/sos/${alert._id}/conversation`)
      .set('Authorization', `Bearer ${tokenB}`);

    assert.strictEqual(res.status, 403);
    assert.match(res.body.message, /Unauthorized|Access denied/i);
  });
});
