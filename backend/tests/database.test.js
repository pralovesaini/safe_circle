import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../src/config/db.js';

describe('Database Connection Suite', () => {
  let mongoServer;

  before(async () => {
    mongoServer = await MongoMemoryServer.create();
  });

  after(async () => {
    await disconnectDB();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  it('should successfully connect to MongoDB using connectDB()', async () => {
    const uri = mongoServer.getUri();
    const conn = await connectDB(uri);

    assert.ok(conn, 'Connection object should exist');
    assert.strictEqual(mongoose.connection.readyState, 1, 'Mongoose connection readyState should be 1 (connected)');
  });

  it('should gracefully disconnect from MongoDB', async () => {
    await disconnectDB();
    assert.strictEqual(mongoose.connection.readyState, 0, 'Mongoose connection readyState should be 0 (disconnected)');
  });

  it('should reject connection when provided with an invalid MongoDB URI', async () => {
    const invalidUri = 'mongodb://127.0.0.1:99999/invalid_port';
    await assert.rejects(async () => {
      await connectDB(invalidUri);
    });
  });
});

