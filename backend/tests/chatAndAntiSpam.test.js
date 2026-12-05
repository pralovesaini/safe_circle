import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import http from 'http';
import { io as Client } from 'socket.io-client';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import request from 'supertest';

import app from '../src/app.js';
import { ENV } from '../src/config/env.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { initSocketServer } from '../src/services/socket.service.js';
import { User, Locality, ChatMessage } from '../src/models/index.js';
import { USER_ROLES } from '../src/constants/roles.js';

describe('SafeCircle Locality Group Chat & Anti-Spam Suite', () => {
  let mongoServer;
  let httpServer;
  let serverPort;
  let localityA;
  let localityB;
  let verifiedUserToken;
  let verifiedUser;
  let unverifiedUserToken;
  let unverifiedUser;
  let moderatorToken;
  let moderatorUser;

  before(async () => {
    mongoServer = await MongoMemoryServer.create();
    await connectDB(mongoServer.getUri());

    httpServer = http.createServer(app);
    initSocketServer(httpServer);

    await new Promise((resolve) => {
      httpServer.listen(0, () => {
        serverPort = httpServer.address().port;
        resolve();
      });
    });

    // Create 2 distinct Localities
    localityA = await Locality.create({
      name: 'Indiranagar Sector 1',
      areaCode: 'INDIRA_TEST_01',
      centerLatitude: 12.9784,
      centerLongitude: 77.6408
    });

    localityB = await Locality.create({
      name: 'Koramangala 4th Block',
      areaCode: 'KORA_TEST_04',
      centerLatitude: 12.9352,
      centerLongitude: 77.6245
    });

    // 1. Verified Citizen in Locality A
    verifiedUser = await User.create({
      fullName: 'Aarav Patel',
      email: 'aarav.verified@test.com',
      password: 'SafePassword123!',
      role: USER_ROLES.CITIZEN,
      locality: localityA._id,
      verificationStatus: 'VERIFIED'
    });
    verifiedUserToken = jwt.sign({ id: verifiedUser._id, role: verifiedUser.role }, ENV.JWT_SECRET, { expiresIn: '1h' });

    // 2. Unverified Citizen in Locality A
    unverifiedUser = await User.create({
      fullName: 'Rohit Sharma',
      email: 'rohit.unverified@test.com',
      password: 'SafePassword123!',
      role: USER_ROLES.CITIZEN,
      locality: localityA._id,
      verificationStatus: 'UNVERIFIED'
    });
    unverifiedUserToken = jwt.sign({ id: unverifiedUser._id, role: unverifiedUser.role }, ENV.JWT_SECRET, { expiresIn: '1h' });

    // 3. Moderator in Locality A
    moderatorUser = await User.create({
      fullName: 'Officer Vikram Singh',
      email: 'vikram.mod@test.com',
      password: 'SafePassword123!',
      role: USER_ROLES.MODERATOR,
      locality: localityA._id,
      verificationStatus: 'VERIFIED'
    });
    moderatorToken = jwt.sign({ id: moderatorUser._id, role: moderatorUser.role }, ENV.JWT_SECRET, { expiresIn: '1h' });
  });

  after(async () => {
    if (httpServer) {
      await new Promise((resolve) => httpServer.close(resolve));
    }
    await disconnectDB();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  // TEST 1 & 8: Socket Authentication & Verification Checks
  it('1. Socket Authentication: should reject socket connection without valid JWT', () => {
    return new Promise((resolve) => {
      const socket = Client(`http://localhost:${serverPort}`, {
        auth: { token: 'invalid_bearer_token' },
        transports: ['websocket'],
        reconnection: false
      });

      socket.on('connect_error', (err) => {
        assert.match(err.message, /invalid or expired/i);
        socket.disconnect();
        resolve();
      });
    });
  });

  it('2. Verified User: should connect to socket and successfully join their assigned locality chat', () => {
    return new Promise((resolve) => {
      const socket = Client(`http://localhost:${serverPort}`, {
        auth: { token: verifiedUserToken },
        transports: ['websocket'],
        reconnection: false
      });

      socket.on('connect', () => {
        socket.emit('join_locality_group', { localityId: localityA._id.toString() }, (res) => {
          assert.strictEqual(res.success, true);
          assert.strictEqual(res.localityId, localityA._id.toString());
          assert.ok(res.activeMemberCount >= 1);
          socket.disconnect();
          resolve();
        });
      });
    });
  });

  it('3. Unverified User: should be blocked from joining the locality group chat', () => {
    return new Promise((resolve) => {
      const socket = Client(`http://localhost:${serverPort}`, {
        auth: { token: unverifiedUserToken },
        transports: ['websocket'],
        reconnection: false
      });

      socket.on('connect', () => {
        socket.emit('join_locality_group', { localityId: localityA._id.toString() }, (res) => {
          assert.strictEqual(res.success, false);
          assert.match(res.error, /verified status/i);
          socket.disconnect();
          resolve();
        });
      });
    });
  });

  it('4. Locality Boundary: should prevent citizen from joining another locality chat group', () => {
    return new Promise((resolve) => {
      const socket = Client(`http://localhost:${serverPort}`, {
        auth: { token: verifiedUserToken },
        transports: ['websocket'],
        reconnection: false
      });

      socket.on('connect', () => {
        socket.emit('join_locality_group', { localityId: localityB._id.toString() }, (res) => {
          assert.strictEqual(res.success, false);
          assert.match(res.error, /own assigned locality/i);
          socket.disconnect();
          resolve();
        });
      });
    });
  });

  it('5. Real-Time Messaging: verified user sends message and peers in room receive it', () => {
    return new Promise((resolve) => {
      const receiverSocket = Client(`http://localhost:${serverPort}`, {
        auth: { token: moderatorToken },
        transports: ['websocket'],
        reconnection: false
      });

      receiverSocket.on('connect', () => {
        receiverSocket.emit('join_locality_group', { localityId: localityA._id.toString() }, () => {
          let senderSocket = null;

          receiverSocket.on('receive_message', (msg) => {
            assert.strictEqual(msg.text, 'Streetlights on 12th Main Road are repaired now.');
            assert.strictEqual(msg.sender.fullName, 'Aarav Patel');
            assert.strictEqual(msg.sender.verificationStatus, 'VERIFIED');
            if (senderSocket) senderSocket.disconnect();
            receiverSocket.disconnect();
            resolve();
          });

          senderSocket = Client(`http://localhost:${serverPort}`, {
            auth: { token: verifiedUserToken },
            transports: ['websocket'],
            reconnection: false
          });

          senderSocket.on('connect', () => {
            senderSocket.emit('join_locality_group', { localityId: localityA._id.toString() }, () => {
              senderSocket.emit('send_message', {
                localityId: localityA._id.toString(),
                text: 'Streetlights on 12th Main Road are repaired now.'
              });
            });
          });
        });
      });
    });
  });

  it('6. Anti-Spam: should reject duplicate messages within sliding window', async () => {
    const res1 = await request(app)
      .post(`/api/chat/groups/${localityA._id}/messages`)
      .set('Authorization', `Bearer ${verifiedUserToken}`)
      .send({ text: 'Community cleanliness drive this Sunday at 8 AM.' });

    assert.strictEqual(res1.status, 201);

    // Duplicate submission
    const res2 = await request(app)
      .post(`/api/chat/groups/${localityA._id}/messages`)
      .set('Authorization', `Bearer ${verifiedUserToken}`)
      .send({ text: 'Community cleanliness drive this Sunday at 8 AM.' });

    assert.strictEqual(res2.status, 400);
    assert.match(res2.body.message, /duplicate message detected/i);
  });

  it('7. Anti-Spam: should reject messages containing prohibited spam/scam phrases', async () => {
    const res = await request(app)
      .post(`/api/chat/groups/${localityA._id}/messages`)
      .set('Authorization', `Bearer ${verifiedUserToken}`)
      .send({ text: 'Earn free money and guaranteed profit, WhatsApp me at +919876543210' });

    assert.strictEqual(res.status, 400);
    assert.match(res.body.message, /spam or scam/i);
  });

  it('8. Anti-Spam: should enforce maximum message length of 500 characters', async () => {
    const longText = 'A'.repeat(505);
    const res = await request(app)
      .post(`/api/chat/groups/${localityA._id}/messages`)
      .set('Authorization', `Bearer ${verifiedUserToken}`)
      .send({ text: longText });

    assert.strictEqual(res.status, 400);
    assert.match(res.body.message, /500 characters/i);
  });

  it('9. Anti-Spam: should enforce per-user rate limit when threshold is exceeded', async () => {
    // Send 5 distinct messages rapidly
    for (let i = 1; i <= 5; i++) {
      await request(app)
        .post(`/api/chat/groups/${localityA._id}/messages`)
        .set('Authorization', `Bearer ${verifiedUserToken}`)
        .send({ text: `Distinct test message sequence #${i} for rate limiting check` });
    }

    // 6th message should trigger rate limit error
    const res6 = await request(app)
      .post(`/api/chat/groups/${localityA._id}/messages`)
      .set('Authorization', `Bearer ${verifiedUserToken}`)
      .send({ text: 'Distinct message #6 exceeding burst rate limit' });

    assert.strictEqual(res6.status, 400);
    assert.match(res6.body.message, /too quickly/i);
  });

  it('10. REST API: unverified user cannot read group messages (HTTP 403 Forbidden)', async () => {
    const res = await request(app)
      .get(`/api/chat/groups/${localityA._id}/messages`)
      .set('Authorization', `Bearer ${unverifiedUserToken}`);

    assert.strictEqual(res.status, 403);
    assert.match(res.body.message, /verified status/i);
  });

  it('11. Message Moderation: moderator can delete a reported/inappropriate message', async () => {
    const postRes = await request(app)
      .post(`/api/chat/groups/${localityA._id}/messages`)
      .set('Authorization', `Bearer ${moderatorToken}`)
      .send({ text: 'Test message scheduled for deletion by moderator.' });

    assert.strictEqual(postRes.status, 201);
    const messageId = postRes.body.data.message._id;

    // Report the message
    const reportRes = await request(app)
      .post(`/api/chat/messages/${messageId}/report`)
      .set('Authorization', `Bearer ${verifiedUserToken}`)
      .send({ reason: 'Inappropriate content' });

    assert.strictEqual(reportRes.status, 200);

    // Delete as Moderator
    const deleteRes = await request(app)
      .delete(`/api/chat/messages/${messageId}`)
      .set('Authorization', `Bearer ${moderatorToken}`)
      .send({ reason: 'Violated community guidelines' });

    assert.strictEqual(deleteRes.status, 200);

    const deletedDoc = await ChatMessage.findById(messageId);
    assert.strictEqual(deletedDoc.isDeleted, true);
    assert.strictEqual(deletedDoc.deletedReason, 'Violated community guidelines');
  });

  it('12. User Blocking: user can block another member and their messages are excluded', async () => {
    // Aarav blocks Vikram
    const blockRes = await request(app)
      .post(`/api/users/block/${moderatorUser._id}`)
      .set('Authorization', `Bearer ${verifiedUserToken}`);

    assert.strictEqual(blockRes.status, 200);

    // Fetch messages as Aarav
    const fetchRes = await request(app)
      .get(`/api/chat/groups/${localityA._id}/messages`)
      .set('Authorization', `Bearer ${verifiedUserToken}`);

    assert.strictEqual(fetchRes.status, 200);
    const messages = fetchRes.body.data.messages;
    const containsBlockedSender = messages.some(
      (m) => m.sender?._id?.toString() === moderatorUser._id.toString()
    );
    assert.strictEqual(containsBlockedSender, false, 'Messages from blocked sender should not appear');
  });
});
