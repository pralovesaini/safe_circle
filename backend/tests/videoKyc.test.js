import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import http from 'http';

import app from '../src/app.js';
import { ENV } from '../src/config/env.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { User, Locality, KycSubmission, AuditLog, Notification } from '../src/models/index.js';
import { USER_ROLES } from '../src/constants/roles.js';
import { initSocketServer } from '../src/services/socket.service.js';

describe('SafeCircle Video KYC & Police Verification Suite', () => {
  let mongoServer;
  let server;
  let locality;
  let citizenUser;
  let citizenToken;
  let policeAdminUser;
  let policeAdminToken;
  let submittedKycId;

  const sampleVideoBuffer = Buffer.from('000000206674797069736f6d0000020069736f6d69736f32', 'hex');
  const sampleDocBuffer = Buffer.from('ffd8ffe000104a46494600010101004800480000ffd9', 'hex');

  before(async () => {
    mongoServer = await MongoMemoryServer.create();
    await connectDB(mongoServer.getUri());

    server = http.createServer(app);
    initSocketServer(server);
    await new Promise((resolve) => server.listen(0, resolve));

    locality = await Locality.create({
      name: 'Jankipuram Sector F',
      areaCode: 'LKO_JANKI',
      centerLatitude: 26.9124,
      centerLongitude: 80.9462
    });

    citizenUser = await User.create({
      fullName: 'Ananya Verma',
      email: 'ananya.citizen@example.com',
      password: 'Password@123',
      role: USER_ROLES.CITIZEN,
      locality: locality._id,
      verificationStatus: 'UNVERIFIED'
    });

    policeAdminUser = await User.create({
      fullName: 'Inspector Vikram Clust',
      email: 'inspector.kyc@example.com',
      password: 'Password@123',
      role: USER_ROLES.POLICE_ADMIN,
      locality: locality._id,
      verificationStatus: 'VERIFIED'
    });

    citizenToken = jwt.sign({ id: citizenUser._id, role: citizenUser.role }, ENV.JWT_SECRET, { expiresIn: '1h' });
    policeAdminToken = jwt.sign({ id: policeAdminUser._id, role: policeAdminUser.role }, ENV.JWT_SECRET, { expiresIn: '1h' });
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await disconnectDB();
    await mongoServer.stop();
  });

  it('1. Blocks citizen from self-verifying without Police Video KYC (403 Forbidden)', async () => {
    const res = await request(app)
      .patch(`/api/users/${citizenUser._id}/verification`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ status: 'VERIFIED' });

    assert.strictEqual(res.statusCode, 403);
    assert.strictEqual(res.body.success, false);
  });

  it('2. Generates a live Video KYC challenge code for the citizen', async () => {
    const res = await request(app)
      .get('/api/users/kyc/challenge')
      .set('Authorization', `Bearer ${citizenToken}`);

    assert.strictEqual(res.statusCode, 200);
    assert.match(res.body.data.verificationCode, /^SC-\d{4}$/);
  });

  it('3. Rejects missing document photo and accepts Video KYC + Aadhaar photo, masks ID, and sets PENDING', async () => {
    const missingDocRes = await request(app)
      .post('/api/users/kyc')
      .set('Authorization', `Bearer ${citizenToken}`)
      .field('fullName', 'Ananya Verma')
      .field('phone', '9876543210')
      .field('idType', 'AADHAAR')
      .field('idNumber', '456789012345')
      .field('address', 'House 12, Sector F, Jankipuram, Lucknow')
      .field('verificationCode', 'SC-4821')
      .attach('video', sampleVideoBuffer, { filename: 'kyc_clip.mp4', contentType: 'video/mp4' });
    assert.strictEqual(missingDocRes.statusCode, 400);

    const res = await request(app)
      .post('/api/users/kyc')
      .set('Authorization', `Bearer ${citizenToken}`)
      .field('fullName', 'Ananya Verma')
      .field('phone', '9876543210')
      .field('idType', 'AADHAAR')
      .field('idNumber', '456789012345')
      .field('address', 'House 12, Sector F, Jankipuram, Lucknow')
      .field('verificationCode', 'SC-4821')
      .attach('video', sampleVideoBuffer, { filename: 'kyc_clip.mp4', contentType: 'video/mp4' })
      .attach('documentPhoto', sampleDocBuffer, { filename: 'aadhaar.jpg', contentType: 'image/jpeg' });

    assert.strictEqual(res.statusCode, 201);
    assert.strictEqual(res.body.data.verificationStatus, 'PENDING');
    assert.strictEqual(res.body.data.kycStatus, 'PENDING');
    assert.strictEqual(res.body.data.submission.idNumberMasked, 'XXXXXXXX-2345');
    assert.strictEqual(res.body.data.submission.videoData, undefined);
    assert.strictEqual(res.body.data.submission.documentPhotoData, undefined);
    assert.ok(['CLOUDINARY', 'IMAGEKIT', 'MONGODB'].includes(res.body.data.submission.storageProvider));

    submittedKycId = res.body.data.submission._id;
    const audit = await AuditLog.findOne({ action: 'KYC_SUBMITTED' }).sort({ timestamp: -1 });
    assert.ok(audit, 'KYC_SUBMITTED audit log should exist');
    assert.strictEqual(String(audit.resourceId), String(submittedKycId));
  });

  it('4. Blocks regular citizen from accessing Police KYC queue or streaming video (403 Forbidden)', async () => {
    const queueRes = await request(app)
      .get('/api/admin/kyc')
      .set('Authorization', `Bearer ${citizenToken}`);
    assert.strictEqual(queueRes.statusCode, 403);

    const videoRes = await request(app)
      .get(`/api/admin/kyc/${submittedKycId}/video?token=${encodeURIComponent(citizenToken)}`);
    assert.strictEqual(videoRes.statusCode, 403);

    const docRes = await request(app)
      .get(`/api/admin/kyc/${submittedKycId}/document?token=${encodeURIComponent(citizenToken)}`);
    assert.strictEqual(docRes.statusCode, 403);
  });

  it('5. Allows Police Admin to inspect KYC queue, stream video & view uploaded ID document', async () => {
    const queueRes = await request(app)
      .get('/api/admin/kyc?status=PENDING')
      .set('Authorization', `Bearer ${policeAdminToken}`);

    assert.strictEqual(queueRes.statusCode, 200);
    assert.strictEqual(queueRes.body.data.pendingCount, 1);
    assert.strictEqual(queueRes.body.data.submissions[0].verificationCode, 'SC-4821');

    const docAdminRes = await request(app)
      .get(`/api/admin/kyc/${submittedKycId}/document?token=${encodeURIComponent(policeAdminToken)}`);
    assert.strictEqual(docAdminRes.statusCode, 200);
    assert.strictEqual(docAdminRes.headers['content-type'], 'image/jpeg');
    assert.strictEqual(Buffer.compare(docAdminRes.body, sampleDocBuffer), 0);

    const fullVideoRes = await request(app)
      .get(`/api/admin/kyc/${submittedKycId}/video?token=${encodeURIComponent(policeAdminToken)}`);
    assert.strictEqual(fullVideoRes.statusCode, 200);
    assert.strictEqual(fullVideoRes.headers['content-type'], 'video/mp4');
    assert.strictEqual(Buffer.compare(fullVideoRes.body, sampleVideoBuffer), 0);

    const rangeVideoRes = await request(app)
      .get(`/api/admin/kyc/${submittedKycId}/video?token=${encodeURIComponent(policeAdminToken)}`)
      .set('Range', 'bytes=0-7');
    assert.strictEqual(rangeVideoRes.statusCode, 206);
    assert.strictEqual(rangeVideoRes.headers['content-range'], `bytes 0-7/${sampleVideoBuffer.length}`);
    assert.strictEqual(rangeVideoRes.body.length, 8);
  });

  it('6. Requires rejection notes and updates citizen status on Police rejection', async () => {
    const badReject = await request(app)
      .patch(`/api/admin/kyc/${submittedKycId}/review`)
      .set('Authorization', `Bearer ${policeAdminToken}`)
      .send({ decision: 'REJECTED', notes: '' });
    assert.strictEqual(badReject.statusCode, 400);

    const rejectRes = await request(app)
      .patch(`/api/admin/kyc/${submittedKycId}/review`)
      .set('Authorization', `Bearer ${policeAdminToken}`)
      .send({ decision: 'REJECTED', notes: 'ID card not clearly readable in video' });

    assert.strictEqual(rejectRes.statusCode, 200);
    assert.strictEqual(rejectRes.body.data.verificationStatus, 'UNVERIFIED');
    assert.strictEqual(rejectRes.body.data.kycStatus, 'REJECTED');

    const statusRes = await request(app)
      .get('/api/users/kyc/status')
      .set('Authorization', `Bearer ${citizenToken}`);
    assert.strictEqual(statusRes.statusCode, 200);
    assert.strictEqual(statusRes.body.data.kycStatus, 'REJECTED');
    assert.strictEqual(statusRes.body.data.kycRejectionReason, 'ID card not clearly readable in video');
  });

  it('7. Allows citizen re-submission and Police approval to unlock VERIFIED citizen status', async () => {
    const resubmit = await request(app)
      .post('/api/users/kyc')
      .set('Authorization', `Bearer ${citizenToken}`)
      .field('fullName', 'Ananya Verma')
      .field('phone', '9876543210')
      .field('idType', 'PAN')
      .field('idNumber', 'ABCDE1234F')
      .field('address', 'House 12, Sector F, Jankipuram, Lucknow')
      .field('verificationCode', 'SC-9015')
      .attach('video', sampleVideoBuffer, { filename: 'kyc_clip_2.mp4', contentType: 'video/mp4' })
      .attach('documentPhoto', sampleDocBuffer, { filename: 'pan.jpg', contentType: 'image/jpeg' });

    assert.strictEqual(resubmit.statusCode, 201);
    const secondId = resubmit.body.data.submission._id;

    const approveRes = await request(app)
      .patch(`/api/admin/kyc/${secondId}/review`)
      .set('Authorization', `Bearer ${policeAdminToken}`)
      .send({ decision: 'APPROVED', notes: 'Face, PAN, and live code verified cleanly' });

    assert.strictEqual(approveRes.statusCode, 200);
    assert.strictEqual(approveRes.body.data.verificationStatus, 'VERIFIED');
    assert.strictEqual(approveRes.body.data.kycStatus, 'APPROVED');

    const updatedCitizen = await User.findById(citizenUser._id);
    assert.strictEqual(updatedCitizen.verificationStatus, 'VERIFIED');
    assert.strictEqual(updatedCitizen.kycStatus, 'APPROVED');
    assert.strictEqual(String(updatedCitizen.latestKycId), String(secondId));

    const notif = await Notification.findOne({ recipient: citizenUser._id }).sort({ createdAt: -1 });
    assert.ok(notif?.title.includes('Approved'));

    const detailsRes = await request(app)
      .get(`/api/admin/users/${citizenUser._id}/details`)
      .set('Authorization', `Bearer ${policeAdminToken}`);
    assert.strictEqual(detailsRes.statusCode, 200);
    assert.strictEqual(detailsRes.body.data.user.verificationStatus, 'VERIFIED');
    assert.strictEqual(detailsRes.body.data.latestKyc.idType, 'PAN');
    assert.strictEqual(detailsRes.body.data.latestKyc.verificationCode, 'SC-9015');
    assert.strictEqual(detailsRes.body.data.kycHistory.length, 2);

    const citizenBlockRes = await request(app)
      .get(`/api/admin/users/${citizenUser._id}/details`)
      .set('Authorization', `Bearer ${citizenToken}`);
    assert.strictEqual(citizenBlockRes.statusCode, 403);
  });
});
