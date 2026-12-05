/**
 * SafeCircle AI Constants
 * Incident categories, severities, and moderation thresholds
 */

export const AI_INCIDENT_CATEGORIES = Object.freeze({
  PUBLIC_SAFETY: 'PUBLIC_SAFETY',
  INFRASTRUCTURE: 'INFRASTRUCTURE',
  HARASSMENT: 'HARASSMENT',
  EMERGENCY_RELATED: 'EMERGENCY_RELATED',
  OTHER: 'OTHER'
});

export const ALL_AI_CATEGORIES = Object.values(AI_INCIDENT_CATEGORIES);

export const AI_SEVERITY_LEVELS = Object.freeze({
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
  CRITICAL: 'CRITICAL'
});

export const ALL_AI_SEVERITIES = Object.values(AI_SEVERITY_LEVELS);

export const PII_TYPES = Object.freeze({
  PHONE: 'PHONE',
  EMAIL: 'EMAIL',
  AADHAAR: 'AADHAAR',
  PAN: 'PAN',
  ADDRESS: 'ADDRESS',
  PINCODE: 'PINCODE'
});

