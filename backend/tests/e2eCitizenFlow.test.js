import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import http from 'http';
import { io as ClientIO } from 'socket.io-client';

import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import {
  User,
  Locality,
  Report,
  ChatMessage,
  HelpRequest,
  TrustedContact,
  SosAlert,
  SosMessage,
  LocationConsent
} from '../src/models/index.js';
import { initSocketServer } from '../src/services/socket.service.js';
import { locationSharingService } from '../src/services/locationSharing.service.js';

describe('SafeCircle End-to-End Citizen 20-Step Journey Suite (Prompt 10 Part 2)', () => {
  let mongoServer;
  let server;
  let serverPort;
  let locality;
  let citizenUser;
  let citizenToken;
  let responderUser;
  let responderToken;
  let socketClient;

  let reportId;
  let helpRequestId;
  let trustedContactId;
  let sosAlertId;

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

    locality = await Locality.create({
      name: 'Vasant Kunj Sector C',
      areaCode: 'DELHI_VK_SEC_C',
      centerLatitude: 28.5244,
      centerLongitude: 77.1588
    });

    // Seed verified responder
    responderUser = await User.create({
      fullName: 'Dr. Sameer Responder',
      email: 'sameer.responder@example.com',
      password: 'Password@123',
      locality: locality._id,
      localityCode: locality.areaCode,
      verificationStatus: 'VERIFIED',
      role: 'CITIZEN'
    });
  });

  after(async () => {
    if (socketClient && socketClient.connected) {
      socketClient.disconnect();
    }
    await disconnectDB();
    await mongoServer.stop();
    await new Promise((resolve) => server.close(resolve));
  });

  // STEP 1: Register
  it('Step 1: Citizen registers a new account', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        fullName: 'Aarav Sharma',
        email: 'aarav.citizen@example.com',
        password: 'SecurePassword123',
        confirmPassword: 'SecurePassword123'
      });

    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.body.success, true);
    citizenToken = res.body.token || res.body.data.token;
    assert.ok(citizenToken);
    citizenUser = res.body.data.user;
  });

  // STEP 2: Verify account
  it('Step 2: Account is marked VERIFIED by community review', async () => {
    await User.findByIdAndUpdate(citizenUser._id, { verificationStatus: 'VERIFIED' });
    const verifiedCheck = await User.findById(citizenUser._id);
    assert.strictEqual(verifiedCheck.verificationStatus, 'VERIFIED');
  });

  // STEP 3: Login
  it('Step 3: Citizen logs in with valid credentials', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'aarav.citizen@example.com',
        password: 'SecurePassword123'
      });

    assert.strictEqual(res.status, 200);
    citizenToken = res.body.token || res.body.data.token;
    assert.ok(citizenToken);
  });

  // STEP 4: Select locality
  it('Step 4: Citizen selects assigned locality', async () => {
    const res = await request(app)
      .patch('/api/users/profile')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ locality: locality._id });

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
  });

  // STEP 5: Join locality group chat
  it('Step 5: Citizen connects to Socket.IO and joins locality room', async () => {
    socketClient = ClientIO(`http://localhost:${serverPort}`, {
      auth: { token: citizenToken },
      transports: ['websocket']
    });

    await new Promise((resolve, reject) => {
      socketClient.on('connect', resolve);
      socketClient.on('connect_error', reject);
    });

    assert.ok(socketClient.connected);

    await new Promise((resolve) => {
      socketClient.emit('join_locality_group', { localityId: locality._id.toString() }, (res) => {
        resolve(res);
      });
    });
  });

  // STEP 6: Send and receive messages
  it('Step 6: Citizen sends and receives a group chat message', async () => {
    let received = false;
    socketClient.on('receive_message', (msg) => {
      if (msg.text === 'Streetlight on main road is flickering') {
        received = true;
      }
    });

    const res = await request(app)
      .post(`/api/chat/groups/${locality._id}/messages`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        text: 'Streetlight on main road is flickering'
      });

    assert.strictEqual(res.status, 201);
    await new Promise((r) => setTimeout(r, 200));
    assert.strictEqual(received, true);
  });

  // STEP 7: Report spam
  it('Step 7: Citizen reports an abusive or spam message in chat', async () => {
    const spamMsg = await ChatMessage.create({
      locality: locality._id,
      sender: responderUser._id,
      text: 'Win 50,000 cash prizes now at www.prize-fake.in'
    });

    const res = await request(app)
      .post(`/api/chat/messages/${spamMsg._id}/report`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ reason: 'Commercial spam promotion' });

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
  });

  // STEP 8 & 9: Submit an incident report and view AI suggestions
  it('Step 8 & 9: Citizen submits incident report with PII and receives AI suggestions', async () => {
    const res = await request(app)
      .post('/api/reports')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        category: 'PUBLIC_SAFETY',
        description: 'Suspicious individual lurking near park. Contact me at 9876543210 or email test@gmail.com.',
        locality: locality._id,
        latitude: 28.5244,
        longitude: 77.1588
      });

    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.body.success, true);
    reportId = res.body.data.report._id;

    // Verify AI sanitized PII
    assert.ok(res.body.data.report.sanitizedDescription);
    assert.ok(!res.body.data.report.sanitizedDescription.includes('9876543210'));
    assert.ok(!res.body.data.report.sanitizedDescription.includes('test@gmail.com'));
    assert.ok(res.body.data.report.aiClassification);
  });

  // STEP 10: View report status
  it('Step 10: Citizen views report status in community feed', async () => {
    const res = await request(app)
      .get(`/api/reports/${reportId}`)
      .set('Authorization', `Bearer ${citizenToken}`);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.data.report._id.toString(), reportId.toString());
    assert.strictEqual(res.body.data.report.reportStatus, 'REPORTED');
  });

  // STEP 11: Create a help request
  it('Step 11: Citizen creates a mutual aid help request', async () => {
    const res = await request(app)
      .post('/api/help-requests')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        title: 'Need jumper cables for car battery',
        description: 'Parked near gate 2, battery dead',
        locality: locality._id,
        approximateLatitude: 28.5244,
        approximateLongitude: 77.1588
      });

    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.body.success, true);
    helpRequestId = res.body.data.helpRequest._id;
  });

  // STEP 12: Manage trusted contacts
  it('Step 12: Citizen manages trusted emergency contacts', async () => {
    const res = await request(app)
      .post('/api/sos/contacts')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        name: 'Dr. Priya Sharma',
        phone: '+919811122233'
      });

    assert.strictEqual(res.status, 201);
    trustedContactId = res.body.data.contact._id;

    const listRes = await request(app)
      .get('/api/sos/contacts')
      .set('Authorization', `Bearer ${citizenToken}`);

    assert.strictEqual(listRes.status, 200);
    assert.ok(listRes.body.data.contacts.length >= 1);
  });

  // STEP 13: Enable or disable nearby location sharing
  it('Step 13: Citizen updates location sharing consent and coordinates', async () => {
    const res = await request(app)
      .post('/api/location/share')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        latitude: 28.5244,
        longitude: 77.1588,
        durationMinutes: 60
      });

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
  });

  // STEP 14: View the nearby safety map
  it('Step 14: Citizen views nearby active responders within 500m geofence', async () => {
    const res = await request(app)
      .get('/api/map/nearby-users?latitude=28.5244&longitude=77.1588')
      .set('Authorization', `Bearer ${citizenToken}`);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    assert.ok(Array.isArray(res.body.data.nearbyUsers));
  });

  // STEP 15: View police stations
  it('Step 15: Citizen views nearest verified police stations', async () => {
    const res = await request(app)
      .get('/api/map/police-stations?latitude=28.5244&longitude=77.1588')
      .set('Authorization', `Bearer ${citizenToken}`);

    assert.strictEqual(res.status, 200);
    assert.ok(res.body.data.policeStations.length >= 1);
    assert.strictEqual(res.body.data.emergencyHelpline, '112');
  });

  // STEP 16: Trigger test-mode SOS
  it('Step 16: Citizen triggers test-mode SOS alert', async () => {
    const res = await request(app)
      .post('/api/sos')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        emergencyType: 'PHYSICAL_SAFETY',
        latitude: 28.5244,
        longitude: 77.1588,
        accuracy: 12
      });

    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.body.success, true);
    sosAlertId = res.body.data.alert._id;
  });

  // STEP 17: Receive default SOS message
  it('Step 17: Citizen verifies default emergency message was attached', async () => {
    const alert = await SosAlert.findById(sosAlertId);
    assert.ok(alert.defaultMessage.includes('EMERGENCY ALERT'));
    assert.strictEqual(alert.status, 'ACTIVE');
  });

  // STEP 18: Open dedicated SOS conversation
  it('Step 18: Citizen opens dedicated SOS emergency conversation', async () => {
    const res = await request(app)
      .get(`/api/sos/${sosAlertId}/conversation`)
      .set('Authorization', `Bearer ${citizenToken}`);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    assert.strictEqual(res.body.data.alert._id.toString(), sosAlertId.toString());
  });

  // STEP 19: Receive responder acknowledgement
  it('Step 19: Verified responder acknowledges the SOS alert', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'sameer.responder@example.com',
        password: 'Password@123'
      });
    responderToken = loginRes.body.token || loginRes.body.data.token;

    const res = await request(app)
      .post(`/api/sos/${sosAlertId}/respond`)
      .set('Authorization', `Bearer ${responderToken}`)
      .send({ notes: 'I am 100 meters away, arriving in 2 minutes.' });

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);

    const alert = await SosAlert.findById(sosAlertId);
    assert.ok(alert.responders.some((r) => r.user.toString() === responderUser._id.toString()));
  });

  // STEP 20: Close or cancel the test SOS
  it('Step 20: Citizen closes/cancels the SOS alert safely', async () => {
    const res = await request(app)
      .patch(`/api/sos/${sosAlertId}/close`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        notes: 'Test completed safely by user'
      });

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);

    const alert = await SosAlert.findById(sosAlertId);
    assert.strictEqual(alert.status, 'CLOSED');
  });
});
