import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDB, disconnectDB } from '../src/config/db.js';
import app from '../src/app.js';
import { Locality } from '../src/models/locality.model.js';
import { User } from '../src/models/user.model.js';
import { USER_ROLES } from '../src/constants/roles.js';

describe('SafeCircle Authentication, User Management & RBAC Suite', () => {
  let mongoServer;
  let sampleLocality;
  let citizenToken;
  let citizenId;
  let moderatorToken;
  let policeToken;

  before(async () => {
    mongoServer = await MongoMemoryServer.create();
    const uri = mongoServer.getUri();
    await connectDB(uri);

    // Create a sample locality for testing
    sampleLocality = await Locality.create({
      name: 'Indiranagar Main',
      areaCode: 'INDIRA_MAIN',
      centerLatitude: 12.9784,
      centerLongitude: 77.6408
    });

    // Create a moderator user
    const moderator = await User.create({
      fullName: 'Community Moderator',
      email: 'moderator@safecircle.org',
      password: 'ModeratorPassword123!',
      role: USER_ROLES.MODERATOR
    });

    // Create a simulated police admin user
    const police = await User.create({
      fullName: 'Police Dispatcher',
      email: 'police@police.gov.in',
      password: 'PolicePassword123!',
      role: USER_ROLES.POLICE_ADMIN
    });

    // Obtain tokens for moderator and police
    const modLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'moderator@safecircle.org', password: 'ModeratorPassword123!' });
    moderatorToken = modLogin.body.data.token;

    const policeLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'police@police.gov.in', password: 'PolicePassword123!' });
    policeToken = policeLogin.body.data.token;
  });

  after(async () => {
    await disconnectDB();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  describe('1. Registration (POST /api/auth/register)', () => {
    it('should register a new citizen successfully and return JWT without exposing password', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          fullName: 'Rohan Verma',
          email: 'rohan@example.com',
          password: 'Password123!',
          confirmPassword: 'Password123!',
          locality: sampleLocality._id.toString()
        });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.success, true);
      assert.ok(res.body.data.token, 'Token must be present in response');
      assert.strictEqual(res.body.data.user.email, 'rohan@example.com');
      assert.strictEqual(res.body.data.user.role, USER_ROLES.CITIZEN);
      assert.strictEqual(res.body.data.user.password, undefined, 'Password must never be returned');

      citizenToken = res.body.data.token;
      citizenId = res.body.data.user._id;
    });

    it('should enforce that newly registered users are strictly CITIZEN, even if role injection is attempted', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          fullName: 'Malicious Attacker',
          email: 'attacker@example.com',
          password: 'Password123!',
          confirmPassword: 'Password123!',
          role: USER_ROLES.POLICE_ADMIN // Role injection attempt
        });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.data.user.role, USER_ROLES.CITIZEN, 'Role must default strictly to CITIZEN');
    });

    it('should reject registration if passwords do not match', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          fullName: 'Mismatch User',
          email: 'mismatch@example.com',
          password: 'Password123!',
          confirmPassword: 'DifferentPassword123!'
        });

      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.body.success, false);
      const passErr = res.body.errors.find((e) => e.field === 'confirmPassword');
      assert.ok(passErr, 'Must include error for password mismatch');
    });

    it('should reject registration if password does not meet strength policy', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          fullName: 'Weak Password User',
          email: 'weak@example.com',
          password: 'weak', // < 8 characters and no number
          confirmPassword: 'weak'
        });

      assert.strictEqual(res.status, 400);
      const passErr = res.body.errors.find((e) => e.field === 'password');
      assert.ok(passErr, 'Must include error for weak password');
    });

    it('should reject registration for duplicate email with 409 Conflict', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          fullName: 'Rohan Duplicate',
          email: 'rohan@example.com', // Duplicate
          password: 'Password123!',
          confirmPassword: 'Password123!'
        });

      assert.strictEqual(res.status, 409);
      assert.strictEqual(res.body.success, false);
      assert.ok(res.body.message.includes('already exists'));
    });
  });

  describe('2. Login (POST /api/auth/login)', () => {
    it('should successfully authenticate user with correct credentials', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'rohan@example.com',
          password: 'Password123!'
        });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.ok(res.body.data.token);
      assert.strictEqual(res.body.data.user.email, 'rohan@example.com');
      assert.strictEqual(res.body.data.user.password, undefined);
    });

    it('should reject invalid password safely without giving away user existence', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'rohan@example.com',
          password: 'WrongPassword999'
        });

      assert.strictEqual(res.status, 401);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.message, 'Invalid email or password.');
    });

    it('should reject non-existent email safely with generic 401', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'ghost_user@example.com',
          password: 'Password123!'
        });

      assert.strictEqual(res.status, 401);
      assert.strictEqual(res.body.message, 'Invalid email or password.');
    });
  });

  describe('3. Current User & Logout (GET /api/auth/me & POST /api/auth/logout)', () => {
    it('should return current authenticated user profile using Bearer token', async () => {
      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${citizenToken}`);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.user.email, 'rohan@example.com');
      assert.strictEqual(res.body.data.user.password, undefined);
    });

    it('should reject request without token with 401 Unauthorized', async () => {
      const res = await request(app).get('/api/auth/me');
      assert.strictEqual(res.status, 401);
      assert.strictEqual(res.body.success, false);
    });

    it('should successfully handle logout endpoint', async () => {
      const res = await request(app)
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${citizenToken}`);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
    });
  });

  describe('4. User Profile APIs (GET & PATCH /api/users/profile)', () => {
    it('should fetch own profile via /api/users/profile', async () => {
      const res = await request(app)
        .get('/api/users/profile')
        .set('Authorization', `Bearer ${citizenToken}`);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.data.user.fullName, 'Rohan Verma');
      assert.strictEqual(res.body.data.user.locality.name, 'Indiranagar Main');
    });

    it('should allow user to update their fullName', async () => {
      const res = await request(app)
        .patch('/api/users/profile')
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({ fullName: 'Rohan K. Verma' });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.data.user.fullName, 'Rohan K. Verma');
    });

    it('should strictly prohibit unauthorized role changes via profile update', async () => {
      const res = await request(app)
        .patch('/api/users/profile')
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({ role: USER_ROLES.POLICE_ADMIN });

      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.body.success, false);
      const roleErr = res.body.errors.find((e) => e.field === 'role');
      assert.ok(roleErr, 'Role modification attempt must trigger validation rejection');
    });

    it('should strictly prohibit email modification via profile update', async () => {
      const res = await request(app)
        .patch('/api/users/profile')
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({ email: 'newemail@example.com' });

      assert.strictEqual(res.status, 400);
      const emailErr = res.body.errors.find((e) => e.field === 'email');
      assert.ok(emailErr, 'Email change attempt must trigger validation rejection');
    });
  });

  describe('5. Password Change (PATCH /api/users/change-password)', () => {
    it('should reject password change with incorrect current password', async () => {
      const res = await request(app)
        .patch('/api/users/change-password')
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          currentPassword: 'IncorrectOldPassword123',
          newPassword: 'BrandNewPassword123!',
          confirmNewPassword: 'BrandNewPassword123!'
        });

      assert.strictEqual(res.status, 400);
      assert.ok(res.body.message.includes('Current password provided is incorrect'));
    });

    it('should successfully change password when current password is valid and new password is confirmed', async () => {
      const res = await request(app)
        .patch('/api/users/change-password')
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          currentPassword: 'Password123!',
          newPassword: 'NewSafePassword2026!',
          confirmNewPassword: 'NewSafePassword2026!'
        });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);

      // Verify that login works with the new password
      const newLogin = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'rohan@example.com',
          password: 'NewSafePassword2026!'
        });
      assert.strictEqual(newLogin.status, 200);

      // Verify that old password fails
      const oldLogin = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'rohan@example.com',
          password: 'Password123!'
        });
      assert.strictEqual(oldLogin.status, 401);
    });
  });

  describe('6. Role-Based Access Control (RBAC Permissions)', () => {
    it('should block CITIZEN from accessing MODERATOR endpoint with 403 Forbidden', async () => {
      const res = await request(app)
        .get('/api/rbac/moderator/dashboard')
        .set('Authorization', `Bearer ${citizenToken}`);

      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.body.success, false);
      assert.ok(res.body.message.includes('Access denied'));
    });

    it('should block CITIZEN from accessing POLICE_ADMIN endpoint with 403 Forbidden', async () => {
      const res = await request(app)
        .get('/api/rbac/police/dashboard')
        .set('Authorization', `Bearer ${citizenToken}`);

      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.body.success, false);
    });

    it('should permit MODERATOR to access MODERATOR endpoint with 200 OK', async () => {
      const res = await request(app)
        .get('/api/rbac/moderator/dashboard')
        .set('Authorization', `Bearer ${moderatorToken}`);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
    });

    it('should block MODERATOR from accessing POLICE_ADMIN console with 403 Forbidden', async () => {
      const res = await request(app)
        .get('/api/rbac/police/dashboard')
        .set('Authorization', `Bearer ${moderatorToken}`);

      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.body.success, false);
    });

    it('should permit POLICE_ADMIN to access POLICE_ADMIN console with 200 OK', async () => {
      const res = await request(app)
        .get('/api/rbac/police/dashboard')
        .set('Authorization', `Bearer ${policeToken}`);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
    });
  });
});
