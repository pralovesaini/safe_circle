import { describe, it } from 'node:test';
import assert from 'node:assert';
import { errorHandler } from '../src/middleware/errorHandler.js';

describe('Error Handling Middleware Suite', () => {
  it('should format Mongoose ValidationError with 400 status', () => {
    const mockError = {
      name: 'ValidationError',
      errors: {
        email: { path: 'email', message: 'Email is invalid' },
        fullName: { path: 'fullName', message: 'Full name is required' }
      }
    };

    let statusCode = null;
    let jsonResponse = null;

    const mockRes = {
      status: (code) => {
        statusCode = code;
        return {
          json: (data) => {
            jsonResponse = data;
          }
        };
      }
    };

    errorHandler(mockError, {}, mockRes, () => {});

    assert.strictEqual(statusCode, 400);
    assert.strictEqual(jsonResponse.success, false);
    assert.strictEqual(jsonResponse.message, 'Validation failed');
    assert.strictEqual(jsonResponse.errors.length, 2);
  });

  it('should format Mongoose CastError with 400 status', () => {
    const mockError = {
      name: 'CastError',
      path: 'locality'
    };

    let statusCode = null;
    let jsonResponse = null;

    const mockRes = {
      status: (code) => {
        statusCode = code;
        return {
          json: (data) => {
            jsonResponse = data;
          }
        };
      }
    };

    errorHandler(mockError, {}, mockRes, () => {});

    assert.strictEqual(statusCode, 400);
    assert.strictEqual(jsonResponse.message, "Invalid format for field 'locality'");
  });

  it('should format duplicate key error (code 11000) with 409 status', () => {
    const mockError = {
      code: 11000,
      keyValue: { email: 'test@example.com' }
    };

    let statusCode = null;
    let jsonResponse = null;

    const mockRes = {
      status: (code) => {
        statusCode = code;
        return {
          json: (data) => {
            jsonResponse = data;
          }
        };
      }
    };

    errorHandler(mockError, {}, mockRes, () => {});

    assert.strictEqual(statusCode, 409);
    assert.ok(jsonResponse.message.includes('email'));
  });
});

