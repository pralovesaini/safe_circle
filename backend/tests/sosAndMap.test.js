import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { io as ClientIO } from 'socket.io-client';
import http from 'http';

import app from '../src/app.js';
import { ENV } from '../src/config/env.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { User, Locality, SosAlert, SosMessage, TrustedContact } from '../src/models/index.js';
import { USER_ROLES } from '../src/constants/roles.js';
import { SOS_STATUS, SOS_EMERGENCY_TYPES } from '../src/constants/statusEnums.js';
import { initSocketServer } from '../src/services/socket.service.js';
import { policeStationService } from '../src/services/policeStation.service.js';
import { locationSharingService } from '../src/services/locationSharing.service.js';

describe('SafeCircle SOS Emergency System, Dedicated SOS Chat & Live Map Suite', () => {
  let mongoServer;
  let server;
  let serverPort;
  let localityA;
  let localityB;
  let senderUser;
  let senderToken;
  let verifiedResponderUser;
  let verifiedResponderToken;
  let unverifiedCitizenUser;
  let unverifiedCitizenToken;
  let bystanderCitizenUser;
  let bystanderCitizenToken;
  let moderatorUser;
  let moderatorToken;

  before(async () => {
    mongoServer = await MongoMemoryServer.create();
    await connectDB(mongoServer.getUri());

    // 1. Create HTTP & Socket.IO Test Server
    server = http.createServer(app);
    initSocketServer(server);
    await new Promise((resolve) => {
      server.listen(0, () => {
        serverPort = server.address().port;
        resolve();
      });
    });

    // 2. Create Localities
    localityA = await Locality.create({
      name: 'Indiranagar 100ft Road',
      areaCode: 'INDIRA_SOS_01',
      centerLatitude: 12.9784,
      centerLongitude: 77.6408
    });

    localityB = await Locality.create({
      name: 'Koramangala 5th Block',
      areaCode: 'KORA_SOS_02',
      centerLatitude: 12.9352,
      centerLongitude: 77.6245
    });

    // 3. Create Users
    senderUser = await User.create({
      fullName: 'Aarav Mehta',
      email: 'aarav.sos@example.com',
      password: 'SafePassword123!',
      role: USER_ROLES.CITIZEN,
      locality: localityA._id,
      verificationStatus: 'VERIFIED'
    });
    senderToken = jwt.sign({ id: senderUser._id, role: senderUser.role }, ENV.JWT_SECRET, { expiresIn: '1h' });

    // Add trusted contacts for sender
    await TrustedContact.create({
      user: senderUser._id,
      contactName: 'Papa Mehta',
      contactNumber: '+919876543210'
    });

    verifiedResponderUser = await User.create({
      fullName: 'Kavita Iyer',
      email: 'kavita.responder@example.com',
      password: 'SafePassword123!',
      role: USER_ROLES.CITIZEN,
      locality: localityA._id,
      verificationStatus: 'VERIFIED'
    });
    verifiedResponderToken = jwt.sign({ id: verifiedResponderUser._id, role: verifiedResponderUser.role }, ENV.JWT_SECRET, { expiresIn: '1h' });

    unverifiedCitizenUser = await User.create({
      fullName: 'Rohan Newbie',
      email: 'rohan.unverif@example.com',
      password: 'SafePassword123!',
      role: USER_ROLES.CITIZEN,
      locality: localityA._id,
      verificationStatus: 'UNVERIFIED'
    });
    unverifiedCitizenToken = jwt.sign({ id: unverifiedCitizenUser._id, role: unverifiedCitizenUser.role }, ENV.JWT_SECRET, { expiresIn: '1h' });

    bystanderCitizenUser = await User.create({
      fullName: 'Vikram Bystander',
      email: 'vikram.bystander@example.com',
      password: 'SafePassword123!',
      role: USER_ROLES.CITIZEN,
      locality: localityA._id,
      verificationStatus: 'VERIFIED'
    });
    bystanderCitizenToken = jwt.sign({ id: bystanderCitizenUser._id, role: bystanderCitizenUser.role }, ENV.JWT_SECRET, { expiresIn: '1h' });

    moderatorUser = await User.create({
      fullName: 'Officer Deshmukh',
      email: 'deshmukh.mod@example.com',
      password: 'SafePassword123!',
      role: USER_ROLES.MODERATOR,
      locality: localityA._id,
      verificationStatus: 'VERIFIED'
    });
    moderatorToken = jwt.sign({ id: moderatorUser._id, role: moderatorUser.role }, ENV.JWT_SECRET, { expiresIn: '1h' });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await disconnectDB();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  // ==========================================
  // PART 1 & 2: SOS CREATION & DEFAULT MESSAGE
  // ==========================================
  describe('1. SOS Alert Creation & Message Generation (Part 1 & 2)', () => {
    let createdSosId;

    it('should create an active SOS alert with default emergency message and coordinates', async () => {
      const res = await request(app)
        .post('/api/sos')
        .set('Authorization', `Bearer ${senderToken}`)
        .send({
          latitude: 12.9784,
          longitude: 77.6408,
          accuracy: 5.5,
          emergencyType: SOS_EMERGENCY_TYPES.PHYSICAL_SAFETY,
          localityId: localityA._id
        });

      assert.strictEqual(res.status, 201);
      const alert = res.body.data.alert;
      assert.ok(alert._id);
      createdSosId = alert._id;
      assert.strictEqual(alert.status, SOS_STATUS.ACTIVE);
      assert.strictEqual(alert.emergencyType, SOS_EMERGENCY_TYPES.PHYSICAL_SAFETY);

      // Verify default message
      assert.strictEqual(
        alert.defaultMessage,
        'EMERGENCY ALERT: A SafeCircle user needs assistance. Please check this alert and respond if you are able to help.'
      );

      // Verify approximate location
      assert.ok(alert.approximateLocation);
      assert.strictEqual(alert.approximateLocation.latitude, 12.98); // Rounded
      assert.strictEqual(alert.approximateLocation.longitude, 77.64);

      // Verify trusted contacts simulated dispatch
      assert.strictEqual(alert.trustedContactsNotified.length, 1);
      assert.strictEqual(alert.trustedContactsNotified[0].name, 'Papa Mehta');
      assert.ok(alert.trustedContactsNotified[0].channel.includes('DEV_MODE'));
    });

    it('should gracefully create SOS when GPS permission is unavailable using locality fallback (Part 1)', async () => {
      const res = await request(app)
        .post('/api/sos')
        .set('Authorization', `Bearer ${senderToken}`)
        .send({
          isPreciseLocationAvailable: false,
          emergencyType: SOS_EMERGENCY_TYPES.MEDICAL,
          localityId: localityA._id
        });

      assert.strictEqual(res.status, 201);
      const alert = res.body.data.alert;
      assert.strictEqual(alert.preciseLocation.isAvailable, false);
      assert.strictEqual(alert.preciseLocation.latitude, null);
      // Fallback coordinates should match locality center
      assert.strictEqual(alert.approximateLocation.latitude, localityA.centerLatitude);
      assert.strictEqual(alert.approximateLocation.longitude, localityA.centerLongitude);
      assert.ok(alert.approximateLocation.address.includes('Precise GPS Unavailable'));
    });
  });

  // ==========================================
  // PART 3 & 5: DEDICATED SOS CONVERSATION & STATUS
  // ==========================================
  describe('2. Dedicated SOS Conversation & Authorization (Part 3 & 5)', () => {
    let activeSos;

    before(async () => {
      activeSos = await SosAlert.findOne({ sender: senderUser._id, status: SOS_STATUS.ACTIVE });
    });

    it('should allow sender to view initial broadcast message in dedicated conversation', async () => {
      const res = await request(app)
        .get(`/api/sos/${activeSos._id}/conversation`)
        .set('Authorization', `Bearer ${senderToken}`);

      assert.strictEqual(res.status, 200);
      assert.ok(res.body.data.messages.length >= 1);
      assert.strictEqual(res.body.data.messages[0].messageType, 'ALERT_BROADCAST');
    });

    it('should allow verified responder to acknowledge the SOS alert (Part 3 & 5)', async () => {
      const res = await request(app)
        .post(`/api/sos/${activeSos._id}/respond`)
        .set('Authorization', `Bearer ${verifiedResponderToken}`)
        .send({
          notes: 'Near 12th cross, arriving on foot within 2 minutes.'
        });

      assert.strictEqual(res.status, 200);
      const alert = res.body.data.alert;
      assert.strictEqual(alert.status, SOS_STATUS.RESPONDER_ACKNOWLEDGED);
      assert.strictEqual(alert.responders.length, 1);
    });

    it('should REJECT unverified citizen from responding to an SOS alert (HTTP 400)', async () => {
      const res = await request(app)
        .post(`/api/sos/${activeSos._id}/respond`)
        .set('Authorization', `Bearer ${unverifiedCitizenToken}`)
        .send({ notes: 'Unverified trying to respond' });

      assert.strictEqual(res.status, 400);
      assert.match(res.body.message, /verified community responders/i);
    });

    it('should STRICTLY REJECT unauthorized bystander from accessing the SOS conversation (HTTP 403 Forbidden)', async () => {
      const res = await request(app)
        .get(`/api/sos/${activeSos._id}/conversation`)
        .set('Authorization', `Bearer ${bystanderCitizenToken}`);

      assert.strictEqual(res.status, 403);
      assert.match(res.body.message, /Access denied/i);
    });

    it('should allow acknowledged responder to post an update message in the SOS conversation', async () => {
      const res = await request(app)
        .post(`/api/sos/${activeSos._id}/messages`)
        .set('Authorization', `Bearer ${verifiedResponderToken}`)
        .send({ text: 'Aarav, I can see you near the pharmacy. Stay where you are.' });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.data.message.text, 'Aarav, I can see you near the pharmacy. Stay where you are.');
    });

    it('should allow community MODERATOR to review and monitor the SOS conversation', async () => {
      const res = await request(app)
        .get(`/api/sos/${activeSos._id}/conversation`)
        .set('Authorization', `Bearer ${moderatorToken}`);

      assert.strictEqual(res.status, 200);
      assert.ok(res.body.data.messages.length >= 2);
    });

    it('should allow sender to mark SOS as CLOSED once assistance is complete (Part 5)', async () => {
      const res = await request(app)
        .patch(`/api/sos/${activeSos._id}/close`)
        .set('Authorization', `Bearer ${senderToken}`)
        .send({ notes: 'Responder arrived safely. Everything under control.' });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.data.alert.status, SOS_STATUS.CLOSED);
      assert.ok(res.body.data.alert.closedAt);
    });
  });

  // ==========================================
  // PART 6 & 7: LIVE MAP & 500M NEARBY USERS FILTERING
  // ==========================================
  describe('3. Location Sharing & 500-Metre Radius Backend Filtering (Part 6 & 7)', () => {
    let nearUser;
    let farUser;

    before(async () => {
      // Create user within 300 meters of center (12.9784, 77.6408)
      nearUser = await User.create({
        fullName: 'Sameer Close',
        email: 'sameer.close@example.com',
        password: 'SafePassword123!',
        role: USER_ROLES.CITIZEN,
        locality: localityA._id,
        verificationStatus: 'VERIFIED'
      });
      // Coordinates ~250m north
      await locationSharingService.shareLocation(nearUser, { latitude: 12.9806, longitude: 77.6408 }, 15);

      // Create user 2.5 kilometers away (outside 500m radius)
      farUser = await User.create({
        fullName: 'Farhan Remote',
        email: 'farhan.remote@example.com',
        password: 'SafePassword123!',
        role: USER_ROLES.CITIZEN,
        locality: localityA._id,
        verificationStatus: 'VERIFIED'
      });
      // Coordinates ~2.5km away
      await locationSharingService.shareLocation(farUser, { latitude: 12.9999, longitude: 77.6550 }, 15);
    });

    it('should strictly return ONLY opted-in users within 500m radius checked on backend (Part 6)', async () => {
      const res = await request(app)
        .get('/api/map/nearby-users?latitude=12.9784&longitude=77.6408&radiusMeters=500')
        .set('Authorization', `Bearer ${senderToken}`);

      assert.strictEqual(res.status, 200);
      const users = res.body.data.users;

      // nearUser must be present
      const nearFound = users.find((u) => u.id.toString() === nearUser._id.toString());
      assert.ok(nearFound, 'Near user within 500m must be present in map results');
      assert.ok(nearFound.distanceMeters <= 500);
      assert.strictEqual(nearFound.isVerifiedResponder, true);

      // farUser must be STRICTLY EXCLUDED by backend
      const farFound = users.find((u) => u.id.toString() === farUser._id.toString());
      assert.strictEqual(farFound, undefined, 'User beyond 500m must be filtered out by backend');
    });

    it('should immediately clear coordinates and exclude user when location sharing is REVOKED (Part 7)', async () => {
      // nearUser revokes sharing
      const token = jwt.sign({ id: nearUser._id, role: nearUser.role }, ENV.JWT_SECRET, { expiresIn: '1h' });
      const revokeRes = await request(app)
        .patch('/api/location/revoke')
        .set('Authorization', `Bearer ${token}`);

      assert.strictEqual(revokeRes.status, 200);
      assert.strictEqual(revokeRes.body.data.isSharing, false);

      // Re-query: nearUser must no longer appear
      const queryRes = await request(app)
        .get('/api/map/nearby-users?latitude=12.9784&longitude=77.6408&radiusMeters=500')
        .set('Authorization', `Bearer ${senderToken}`);

      const users = queryRes.body.data.users;
      const found = users.find((u) => u.id.toString() === nearUser._id.toString());
      assert.strictEqual(found, undefined, 'Revoked user must disappear immediately from nearby map');
    });

    it('should exclude stale location updates older than 15 minutes (Part 6)', async () => {
      // Manually backdate farUser's update to 20 minutes ago within 500m
      await User.findByIdAndUpdate(farUser._id, {
        'locationSharing.latitude': 12.9785,
        'locationSharing.longitude': 77.6409,
        'locationSharing.updatedAt': new Date(Date.now() - 25 * 60 * 1000), // 25 mins ago
        'locationSharing.expiresAt': new Date(Date.now() - 10 * 60 * 1000)
      });

      const res = await request(app)
        .get('/api/map/nearby-users?latitude=12.9784&longitude=77.6408&radiusMeters=500')
        .set('Authorization', `Bearer ${senderToken}`);

      const users = res.body.data.users;
      const found = users.find((u) => u.id.toString() === farUser._id.toString());
      assert.strictEqual(found, undefined, 'Expired location update must not appear in nearby active users');
    });
  });

  // ==========================================
  // PART 8 & 12: POLICE STATIONS & SAFEGUARDS
  // ==========================================
  describe('4. Verified Police Stations & 112 Emergency Safeguards (Part 8 & 12)', () => {
    it('should return verified police stations with distance, phone numbers, and official disclaimer', async () => {
      const res = await request(app)
        .get('/api/map/police-stations?latitude=12.9784&longitude=77.6408')
        .set('Authorization', `Bearer ${senderToken}`);

      assert.strictEqual(res.status, 200);
      const stations = res.body.data.policeStations;
      assert.ok(stations.length >= 2);

      const indiranagarPs = stations.find((s) => s.id === 'ps_blr_indiranagar');
      assert.ok(indiranagarPs);
      assert.strictEqual(indiranagarPs.name, 'Indiranagar Police Station');
      assert.ok(indiranagarPs.phone.startsWith('080-'));
      assert.strictEqual(indiranagarPs.isOfficiallyAffiliated, false);
      assert.ok(indiranagarPs.directionsUrl.includes('google.com/maps'));
      assert.ok(indiranagarPs.disclaimer.includes('112'));
    });

    it('should return active SOS markers on map with approximate coordinates (Part 6 & 10)', async () => {
      // Create new active SOS for map test
      await request(app)
        .post('/api/sos')
        .set('Authorization', `Bearer ${senderToken}`)
        .send({
          latitude: 12.9784,
          longitude: 77.6408,
          emergencyType: SOS_EMERGENCY_TYPES.ACCIDENT,
          localityId: localityA._id
        });

      const res = await request(app)
        .get(`/api/map/active-sos?locality=${localityA._id}`)
        .set('Authorization', `Bearer ${senderToken}`);

      assert.strictEqual(res.status, 200);
      const markers = res.body.data.markers;
      assert.ok(markers.length >= 1);
      assert.ok(markers[0].approximateLatitude);
      assert.strictEqual(markers[0].status, 'ACTIVE');
    });
  });

  // ==========================================
  // PART 11: SOCKET.IO AUTH & ROOM SECURITY
  // ==========================================
  describe('5. Socket.IO SOS Authorization & Events (Part 11)', () => {
    let clientSocket;
    let unauthorizedSocket;
    let activeAlert;

    before(async () => {
      activeAlert = await SosAlert.findOne({ status: SOS_STATUS.ACTIVE });
    });

    after(() => {
      if (clientSocket && clientSocket.connected) clientSocket.disconnect();
      if (unauthorizedSocket && unauthorizedSocket.connected) unauthorizedSocket.disconnect();
    });

    it('should reject unauthorized socket from joining private SOS room', (t, done) => {
      unauthorizedSocket = ClientIO(`http://localhost:${serverPort}`, {
        auth: { token: bystanderCitizenToken }
      });

      unauthorizedSocket.on('connect', () => {
        unauthorizedSocket.emit('join_sos_room', { sosId: activeAlert._id }, (response) => {
          assert.strictEqual(response.success, false);
          assert.match(response.error, /Unauthorized/i);
          done();
        });
      });
    });

    it('should allow authorized SOS sender to join private SOS room', (t, done) => {
      clientSocket = ClientIO(`http://localhost:${serverPort}`, {
        auth: { token: senderToken }
      });

      clientSocket.on('connect', () => {
        clientSocket.emit('join_sos_room', { sosId: activeAlert._id }, (response) => {
          assert.strictEqual(response.success, true);
          assert.strictEqual(response.sosId.toString(), activeAlert._id.toString());
          done();
        });
      });
    });
  });
});

