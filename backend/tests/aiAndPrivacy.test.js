import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import request from 'supertest';

import app from '../src/app.js';
import { ENV } from '../src/config/env.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { User, Locality, Report } from '../src/models/index.js';
import { USER_ROLES } from '../src/constants/roles.js';

import { piiRedactor } from '../src/ai/services/piiRedactor.service.js';
import { classifierService } from '../src/ai/services/classifier.service.js';
import { chatSpamService } from '../src/ai/services/chatSpam.service.js';
import { LocalHinglishNlpProvider } from '../src/ai/providers/localHinglishNlpProvider.js';
import { HostedModelProvider } from '../src/ai/providers/hostedModelProvider.js';
import { ModelEvaluator } from '../src/ai/evaluation/evaluator.js';

describe('SafeCircle AI Incident Classification, PII Redaction & Spam Suite', () => {
  let mongoServer;
  let testLocality;
  let citizenUser;
  let citizenToken;

  before(async () => {
    mongoServer = await MongoMemoryServer.create();
    await connectDB(mongoServer.getUri());

    testLocality = await Locality.create({
      name: 'Indiranagar 100ft',
      areaCode: 'INDIRA_AI_01',
      centerLatitude: 12.9784,
      centerLongitude: 77.6408
    });

    citizenUser = await User.create({
      fullName: 'Priya Sharma',
      email: 'priya.ai.test@example.com',
      password: 'SafePassword123!',
      role: USER_ROLES.CITIZEN,
      locality: testLocality._id,
      verificationStatus: 'VERIFIED'
    });
    citizenToken = jwt.sign({ id: citizenUser._id, role: citizenUser.role }, ENV.JWT_SECRET, { expiresIn: '1h' });
  });

  after(async () => {
    await disconnectDB();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  // ==========================================
  // PART 1: INCIDENT CLASSIFICATION (Hindi, English, Hinglish)
  // ==========================================
  describe('1. Multilingual Incident Classification', () => {
    it('should classify Hindi Devanagari infrastructure report', async () => {
      const text = 'सड़क की बत्ती पिछले तीन दिन से खराब है और बहुत अंधेरा रहता है';
      const result = await classifierService.classify(text);

      assert.strictEqual(result.category, 'INFRASTRUCTURE');
      assert.ok(result.confidence >= 0.65, 'Confidence should be >= 0.65');
      assert.strictEqual(result.isVerifiedSuggestion, false, 'AI should never auto-verify');
      assert.ok(result.explanation.length > 5);
    });

    it('should classify Hinglish harassment report with HIGH severity', async () => {
      const text = 'Metro pillar ke paas kuch ladke peecha kar rahe the aur chhedkhani kar rahe the';
      const result = await classifierService.classify(text);

      assert.strictEqual(result.category, 'HARASSMENT');
      assert.strictEqual(result.severity, 'HIGH');
      assert.strictEqual(result.needsHumanReview, true, 'High severity incidents must require human review');
    });

    it('should classify code-mixed severe emergency report with CRITICAL severity', async () => {
      const text = 'Urgent help needed Indiranagar main road par car ka accident ho gaya hai khoon beh raha hai jaldi aao';
      const result = await classifierService.classify(text);

      assert.strictEqual(result.category, 'EMERGENCY_RELATED');
      assert.strictEqual(result.severity, 'CRITICAL');
      assert.ok(result.confidence >= 0.75);
    });

    it('should classify Hinglish theft and public safety report', async () => {
      const text = 'Bhai bazaar ke paas aunty ki chain snatching karke do ladke bike se bhag gaye';
      const result = await classifierService.classify(text);

      assert.strictEqual(result.category, 'PUBLIC_SAFETY');
    });

    it('should classify non-hazardous civic complaints as OTHER', async () => {
      const text = 'Kachre ka dher laga hai safai nahi hui aur awara kutte ghoom rahe hain';
      const result = await classifierService.classify(text);

      assert.strictEqual(result.category, 'OTHER');
      assert.strictEqual(result.severity, 'LOW');
    });
  });

  // ==========================================
  // PART 2: PII REDACTION
  // ==========================================
  describe('2. PII Detection and Redaction', () => {
    it('should detect and redact Indian phone numbers in various formats', () => {
      const input = 'Call me on +91 9876543210 or 98765 43210 or landline 080-25251234 for details';
      const result = piiRedactor.redact(input);

      assert.strictEqual(result.hasPii, true);
      assert.ok(result.redactedTypes.includes('PHONE'));
      assert.ok(!result.sanitizedText.includes('9876543210'));
      assert.ok(!result.sanitizedText.includes('080-25251234'));
      assert.ok(result.sanitizedText.includes('[REDACTED PHONE]'));
    });

    it('should detect and redact email addresses', () => {
      const input = 'Please send report proof to priya.sharma99@gmail.com immediately';
      const result = piiRedactor.redact(input);

      assert.strictEqual(result.hasPii, true);
      assert.ok(result.redactedTypes.includes('EMAIL'));
      assert.ok(!result.sanitizedText.includes('priya.sharma99@gmail.com'));
      assert.ok(result.sanitizedText.includes('[REDACTED EMAIL]'));
    });

    it('should detect and redact Indian Aadhaar numbers', () => {
      const input = 'Victim Aadhaar number is 5421 8901 2345 noted at scene';
      const result = piiRedactor.redact(input);

      assert.strictEqual(result.hasPii, true);
      assert.ok(result.redactedTypes.includes('AADHAAR'));
      assert.ok(!result.sanitizedText.includes('5421 8901 2345'));
      assert.ok(result.sanitizedText.includes('[REDACTED AADHAAR]'));
    });

    it('should detect and redact Indian PAN card identifiers', () => {
      const input = 'Tax registration reference was ABCDE1234F on the invoice';
      const result = piiRedactor.redact(input);

      assert.strictEqual(result.hasPii, true);
      assert.ok(result.redactedTypes.includes('PAN'));
      assert.ok(!result.sanitizedText.includes('ABCDE1234F'));
      assert.ok(result.sanitizedText.includes('[REDACTED PAN]'));
    });

    it('should detect and redact residential addresses and PIN codes', () => {
      const input = 'Incident happened near Flat No 402, Sunshine Apartments, PIN 560038';
      const result = piiRedactor.redact(input);

      assert.strictEqual(result.hasPii, true);
      assert.ok(result.redactedTypes.includes('ADDRESS'));
      assert.ok(result.redactedTypes.includes('PINCODE'));
      assert.ok(result.sanitizedText.includes('[REDACTED ADDRESS]'));
      assert.ok(result.sanitizedText.includes('[REDACTED PINCODE]'));
    });
  });

  // ==========================================
  // PART 3: CHAT SPAM DETECTION & FALSE POSITIVES
  // ==========================================
  describe('3. Chat Spam Moderation & Safeguards', () => {
    it('should block commercial promotional spam and unwanted links', async () => {
      const spamMsg = 'Earn free money daily! Join our telegram group https://t.me/freecrypto prize lottery';
      await assert.rejects(
        async () => {
          await chatSpamService.evaluate(citizenUser, spamMsg);
        },
        /spam|scam/i
      );
    });

    it('CRITICAL: must NOT block legitimate emergency messages containing urgent language', async () => {
      const emergencyMsg = 'Emergency! Accident near metro station, please send ambulance quickly!';
      const result = await chatSpamService.evaluate(citizenUser, emergencyMsg);

      assert.strictEqual(result.isSpam, false);
      assert.strictEqual(result.needsModeratorReview, false);
      assert.ok(result.spamScore <= 0.1, 'Spam score must be minimal for emergencies');
    });

    it('CRITICAL: must NOT block Hinglish emergency message ("bachao")', async () => {
      const hinglishEmergency = 'Bhai bachao 12th cross par aag lag gayi hai';
      const result = await chatSpamService.evaluate(citizenUser, hinglishEmergency);

      assert.strictEqual(result.isSpam, false);
      assert.ok(result.spamScore <= 0.1);
    });

    it('should reject duplicate chat messages within sliding window', async () => {
      const msg = 'Cleanliness drive scheduled for next weekend morning';
      await chatSpamService.evaluate(citizenUser, msg);

      await assert.rejects(
        async () => {
          await chatSpamService.evaluate(citizenUser, msg);
        },
        /duplicate message/i
      );
    });
  });

  // ==========================================
  // PART 4: PROVIDER ADAPTERS, TIMEOUT & FAILOVER
  // ==========================================
  describe('4. AI Provider Replaceability & Failover', () => {
    it('should gracefully failover when hosted provider times out', async () => {
      // Mock hosted provider pointing to non-routable port with 50ms timeout
      const failingHostedProvider = new HostedModelProvider({
        apiKey: 'dummy_key',
        endpoint: 'http://10.255.255.1:9999/ai/classify',
        timeoutMs: 60
      });

      const start = Date.now();
      const res = await failingHostedProvider.classifyReport('Street light wire snapped near road');
      const duration = Date.now() - start;

      // Should complete quickly and fallback to local NLP
      assert.ok(duration < 250, 'Timeout must trigger fast failover');
      assert.strictEqual(res.category, 'INFRASTRUCTURE');
      assert.ok(res.fallbackReason);
    });

    it('should allow dynamic swapping of AI providers in ClassifierService', async () => {
      const customLocalProvider = new LocalHinglishNlpProvider();
      classifierService.setProvider(customLocalProvider);

      assert.strictEqual(classifierService.getProviderName(), 'LocalHinglishNlpProvider');
      const res = await classifierService.classify('Aag lagi hai factory me');
      assert.strictEqual(res.category, 'EMERGENCY_RELATED');
    });
  });

  // ==========================================
  // PART 5: BACKEND INTEGRATION (POST /api/reports)
  // ==========================================
  describe('5. Backend Report Integration with AI & Privacy', () => {
    it('should sanitize PII and attach AI classification on report creation', async () => {
      const res = await request(app)
        .post('/api/reports')
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          description: 'A speeding car hit a pedestrian near 100ft road. Contact me at 9876543210 or help@test.com. Blood on pavement.',
          latitude: 12.9784,
          longitude: 77.6408,
          locality: testLocality._id
        });

      assert.strictEqual(res.status, 201);
      const report = res.body.data.report;

      // Check PII redaction fields
      assert.strictEqual(report.piiRedaction.hasPii, true);
      assert.ok(report.piiRedaction.redactedTypes.includes('PHONE'));
      assert.ok(report.piiRedaction.redactedTypes.includes('EMAIL'));
      assert.ok(report.sanitizedDescription.includes('[REDACTED PHONE]'));
      assert.ok(report.sanitizedDescription.includes('[REDACTED EMAIL]'));

      // Check AI Classification fields
      assert.strictEqual(report.aiClassification.category, 'EMERGENCY_RELATED');
      assert.strictEqual(report.aiClassification.severity, 'CRITICAL');
      assert.ok(report.aiClassification.confidence > 0.7);
    });

    it('should protect PII and show sanitized description in public community feed', async () => {
      const res = await request(app)
        .get('/api/reports')
        .set('Authorization', `Bearer ${citizenToken}`);

      assert.strictEqual(res.status, 200);
      const reports = res.body.data.reports;
      assert.ok(reports.length > 0);

      // Verify no raw phone numbers in returned report list
      for (const r of reports) {
        assert.ok(!r.description?.includes('9876543210'));
      }
    });
  });

  // ==========================================
  // PART 6: HELD-OUT SYNTHETIC DATASET BENCHMARK EVALUATION
  // ==========================================
  describe('6. Held-Out Synthetic Benchmark Evaluation', () => {
    it('should achieve >85% Macro-F1 with <15ms average latency on held-out dataset', async () => {
      const evaluator = new ModelEvaluator(new LocalHinglishNlpProvider());
      const metrics = await evaluator.evaluate();

      assert.strictEqual(metrics.metadata.totalSamples, 250);
      assert.ok(metrics.summary.accuracy >= 0.85, `Expected accuracy >= 0.85, got ${metrics.summary.accuracy}`);
      assert.ok(metrics.summary.macroF1 >= 0.85, `Expected Macro-F1 >= 0.85, got ${metrics.summary.macroF1}`);
      assert.ok(metrics.summary.avgLatencyMs < 15, `Expected latency < 15ms, got ${metrics.summary.avgLatencyMs}ms`);

      // Verify all 5 categories are benchmarked
      const classes = Object.keys(metrics.perClassMetrics);
      assert.strictEqual(classes.length, 5);
      for (const cls of classes) {
        assert.ok(metrics.perClassMetrics[cls].f1Score >= 0.75, `${cls} F1 score should be >= 0.75`);
      }
    });
  });
});
