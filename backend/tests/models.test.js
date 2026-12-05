import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../src/config/db.js';
import {
  User,
  Locality,
  Report,
  IncidentCluster,
  HelpRequest,
  HelpOffer,
  TrustedContact,
  LocationConsent,
  Notice,
  AuditLog
} from '../src/models/index.js';
import { USER_ROLES } from '../src/constants/roles.js';
import { INCIDENT_CATEGORIES, INCIDENT_SEVERITY } from '../src/constants/incidentEnums.js';
import {
  REPORT_STATUS,
  HELP_REQUEST_STATUS,
  HELP_OFFER_STATUS,
  LOCATION_CONSENT_STATUS
} from '../src/constants/statusEnums.js';

describe('SafeCircle Mongoose Models & Architecture Suite', () => {
  let mongoServer;

  before(async () => {
    mongoServer = await MongoMemoryServer.create();
    const uri = mongoServer.getUri();
    await connectDB(uri);
  });

  after(async () => {
    await disconnectDB();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  describe('1. User Model & Security', () => {
    it('should create a valid citizen user and automatically hash password with bcrypt', async () => {
      const rawPassword = 'SecurePassword123!';
      const user = await User.create({
        fullName: 'Aarav Sharma',
        email: 'aarav@example.com',
        password: rawPassword,
        role: USER_ROLES.CITIZEN
      });

      assert.ok(user._id);
      assert.strictEqual(user.fullName, 'Aarav Sharma');
      assert.notStrictEqual(user.password, rawPassword, 'Password must be hashed');
      assert.ok(user.password.startsWith('$2'), 'Hashed password must start with bcrypt prefix ($2)');

      // Test comparePassword instance method
      const isMatch = await user.comparePassword(rawPassword);
      assert.strictEqual(isMatch, true, 'comparePassword should return true for valid password');

      const isWrong = await user.comparePassword('WrongPassword');
      assert.strictEqual(isWrong, false, 'comparePassword should return false for invalid password');
    });

    it('should never expose password field in JSON serialization', async () => {
      const user = await User.findOne({ email: 'aarav@example.com' });
      const json = user.toJSON();

      assert.strictEqual(json.password, undefined, 'Password must be stripped from JSON output');
      assert.strictEqual(json.__v, undefined, '__v must be stripped from JSON output');
    });

    it('should fail validation when required fields are missing or invalid', async () => {
      await assert.rejects(
        async () => {
          await User.create({
            fullName: 'No Email User'
            // missing email and password
          });
        },
        /ValidationError/,
        'Validation error must be raised when required fields are omitted'
      );

      await assert.rejects(
        async () => {
          await User.create({
            fullName: 'Bad Email',
            email: 'not-an-email',
            password: 'password123'
          });
        },
        /valid email address/,
        'Validation error must be raised for invalid email regex'
      );
    });

    it('should enforce unique index on email', async () => {
      await User.init(); // Ensure indexes are built
      await assert.rejects(
        async () => {
          await User.create({
            fullName: 'Duplicate Email User',
            email: 'aarav@example.com', // Duplicate
            password: 'secretPassword'
          });
        },
        /E11000/,
        'Duplicate key error must be thrown for duplicate email'
      );
    });
  });

  describe('2. Locality Model & Indexing', () => {
    it('should create a locality with uppercase areaCode and valid coordinates', async () => {
      const locality = await Locality.create({
        name: 'Indiranagar 100ft Road',
        areaCode: 'indira_100', // Should be normalized to uppercase
        centerLatitude: 12.9784,
        centerLongitude: 77.6408
      });

      assert.ok(locality._id);
      assert.strictEqual(locality.areaCode, 'INDIRA_100');
    });

    it('should reject latitude or longitude out of physical bounds', async () => {
      await assert.rejects(async () => {
        await Locality.create({
          name: 'Invalid Lat Locality',
          areaCode: 'BAD_LAT',
          centerLatitude: 150.0, // Invalid lat > 90
          centerLongitude: 77.0
        });
      }, /Latitude must be between -90 and 90/);
    });

    it('should enforce unique areaCode index', async () => {
      await Locality.init();
      await assert.rejects(async () => {
        await Locality.create({
          name: 'Duplicate Area Code',
          areaCode: 'INDIRA_100', // duplicate
          centerLatitude: 12.9,
          centerLongitude: 77.6
        });
      }, /E11000/);
    });
  });

  describe('3. Report Model, References & Compound Indexes', () => {
    let testUser;
    let testLocality;

    before(async () => {
      testUser = await User.findOne({ email: 'aarav@example.com' });
      testLocality = await Locality.findOne({ areaCode: 'INDIRA_100' });
    });

    it('should create a report and populate User and Locality references', async () => {
      const report = await Report.create({
        user: testUser._id,
        locality: testLocality._id,
        description: 'Street light near crossroad #4 is broken and area is dark.',
        sanitizedDescription: 'Street light near crossroad #4 is broken and area is dark.',
        category: INCIDENT_CATEGORIES.POOR_LIGHTING,
        severity: INCIDENT_SEVERITY.MEDIUM,
        latitude: 12.9782,
        longitude: 77.6405,
        isAnonymous: false
      });

      assert.ok(report._id);
      assert.strictEqual(report.reportStatus, REPORT_STATUS.REPORTED);

      // Verify population of references
      const populated = await Report.findById(report._id)
        .populate('user', 'fullName email')
        .populate('locality', 'name areaCode');

      assert.strictEqual(populated.user.fullName, 'Aarav Sharma');
      assert.strictEqual(populated.locality.name, 'Indiranagar 100ft Road');
    });

    it('should verify compound indexes exist on Report collection', async () => {
      await Report.init();
      const indexes = await Report.collection.indexes();
      const indexNames = indexes.map((idx) => Object.keys(idx.key).join('_'));

      assert.ok(indexNames.includes('locality_createdAt'), 'Report must have compound index on locality and createdAt');
      assert.ok(indexNames.includes('category_severity'), 'Report must have compound index on category and severity');
    });
  });

  describe('4. IncidentCluster Model & Virtual Relations', () => {
    it('should create an incident cluster referencing locality', async () => {
      const locality = await Locality.findOne({ areaCode: 'INDIRA_100' });
      const cluster = await IncidentCluster.create({
        locality: locality._id,
        category: INCIDENT_CATEGORIES.POOR_LIGHTING,
        reportCount: 3,
        approximateLocation: {
          latitude: 12.978,
          longitude: 77.641,
          address: 'Indiranagar 100ft Road intersection'
        }
      });

      assert.ok(cluster._id);
      assert.strictEqual(cluster.reportCount, 3);
    });
  });

  describe('5. HelpRequest & HelpOffer System', () => {
    it('should create a help request and link a help offer', async () => {
      const requester = await User.findOne({ email: 'aarav@example.com' });
      const locality = await Locality.findOne({ areaCode: 'INDIRA_100' });

      // Create a volunteer helper user
      const helper = await User.create({
        fullName: 'Priya Patel',
        email: 'priya@example.com',
        password: 'Password123!',
        role: USER_ROLES.CITIZEN
      });

      const expiry = new Date(Date.now() + 2 * 60 * 60 * 1000); // 2 hours
      const helpRequest = await HelpRequest.create({
        requester: requester._id,
        locality: locality._id,
        description: 'Need volunteer accompaniment walking to metro station.',
        approximateLatitude: 12.978,
        approximateLongitude: 77.641,
        status: HELP_REQUEST_STATUS.OPEN,
        expiresAt: expiry
      });

      assert.ok(helpRequest._id);

      // Create HelpOffer
      const offer = await HelpOffer.create({
        request: helpRequest._id,
        helper: helper._id,
        status: HELP_OFFER_STATUS.PENDING
      });

      assert.ok(offer._id);
      assert.strictEqual(offer.status, HELP_OFFER_STATUS.PENDING);

      // Populate offer helper
      const populatedOffer = await HelpOffer.findById(offer._id).populate('helper', 'fullName');
      assert.strictEqual(populatedOffer.helper.fullName, 'Priya Patel');
    });

    it('should verify HelpRequest compound index on locality and status', async () => {
      await HelpRequest.init();
      const indexes = await HelpRequest.collection.indexes();
      const indexNames = indexes.map((idx) => Object.keys(idx.key).join('_'));

      assert.ok(indexNames.includes('locality_status'), 'HelpRequest must have compound index on locality and status');
    });
  });

  describe('6. TrustedContact Model', () => {
    it('should create trusted contacts linked to a user', async () => {
      const user = await User.findOne({ email: 'aarav@example.com' });

      const contact = await TrustedContact.create({
        user: user._id,
        contactName: 'Sunita Sharma',
        contactNumber: '+919876543210'
      });

      assert.ok(contact._id);
      assert.strictEqual(contact.contactName, 'Sunita Sharma');
    });
  });

  describe('7. LocationConsent Model & Expiration Check', () => {
    it('should validate consent status and expiration method', async () => {
      const requester = await User.findOne({ email: 'aarav@example.com' });
      const helper = await User.findOne({ email: 'priya@example.com' });

      const activeExpiry = new Date(Date.now() + 30 * 60 * 1000); // 30 minutes in future
      const consent = await LocationConsent.create({
        requester: requester._id,
        helper: helper._id,
        consentStatus: LOCATION_CONSENT_STATUS.GRANTED,
        expiresAt: activeExpiry
      });

      assert.strictEqual(consent.isValid(), true, 'Active non-revoked consent within time window should be valid');

      // Test expired consent
      const expiredConsent = new LocationConsent({
        requester: requester._id,
        helper: helper._id,
        consentStatus: LOCATION_CONSENT_STATUS.GRANTED,
        expiresAt: new Date(Date.now() - 1000) // expired
      });
      assert.strictEqual(expiredConsent.isValid(), false, 'Expired consent should be invalid');
    });
  });

  describe('8. Notice & AuditLog Models', () => {
    it('should create a safety notice linked to locality and moderator author', async () => {
      const locality = await Locality.findOne({ areaCode: 'INDIRA_100' });
      const moderator = await User.create({
        fullName: 'Officer Vikram',
        email: 'vikram@police.gov.in',
        password: 'Password123!',
        role: USER_ROLES.POLICE_ADMIN
      });

      const notice = await Notice.create({
        locality: locality._id,
        author: moderator._id,
        title: 'Road Maintenance on 100ft Road',
        content: 'Street light repair scheduled tonight between 11 PM and 2 AM. Commuters advise extra caution.'
      });

      assert.ok(notice._id);
      assert.strictEqual(notice.title, 'Road Maintenance on 100ft Road');
    });

    it('should record an audit log entry for traceability', async () => {
      const moderator = await User.findOne({ email: 'vikram@police.gov.in' });

      const log = await AuditLog.create({
        actor: moderator._id,
        action: 'NOTICE_PUBLISHED',
        resourceType: 'Notice',
        metadata: { locality: 'INDIRA_100' }
      });

      assert.ok(log._id);
      assert.strictEqual(log.action, 'NOTICE_PUBLISHED');
      assert.ok(log.timestamp instanceof Date);
    });
  });
});
