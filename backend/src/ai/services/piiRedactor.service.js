import { PII_TYPES } from '../constants.js';

/**
 * SafeCircle Privacy Engine: Multilingual PII Detection and Redaction Service
 * Detects sensitive personal data and replaces them with privacy markers.
 */
export class PiiRedactorService {
  /**
   * Redact Personally Identifiable Information from text
   * @param {string} text - Raw input text
   * @returns {{ hasPii: boolean, redactedTypes: string[], sanitizedText: string }}
   */
  redact(text) {
    if (!text || typeof text !== 'string') {
      return { hasPii: false, redactedTypes: [], sanitizedText: text || '' };
    }

    let sanitized = text;
    const detectedTypes = new Set();

    // 1. Email Addresses
    const emailPattern = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
    if (emailPattern.test(sanitized)) {
      detectedTypes.add(PII_TYPES.EMAIL);
      sanitized = sanitized.replace(emailPattern, '[REDACTED EMAIL]');
    }

    // 2. Indian Aadhaar Card (12 digits, spaced or hyphenated or continuous)
    const aadhaarPattern = /\b[2-9]{1}\d{3}[\s\-]?\d{4}[\s\-]?\d{4}\b/g;
    if (aadhaarPattern.test(sanitized)) {
      detectedTypes.add(PII_TYPES.AADHAAR);
      sanitized = sanitized.replace(aadhaarPattern, '[REDACTED AADHAAR]');
    }

    // 3. Indian PAN Card (5 letters + 4 digits + 1 letter)
    const panPattern = /\b[A-Z]{5}[0-9]{4}[A-Z]{1}\b/g;
    if (panPattern.test(sanitized)) {
      detectedTypes.add(PII_TYPES.PAN);
      sanitized = sanitized.replace(panPattern, '[REDACTED PAN]');
    }

    // 4. Phone Numbers (Indian 10-digit mobile, +91 prefixed, spaced, hyphenated, or landline)
    const phonePattern = /(?:(?:\+91[\-\s]?)?0?(?:[6789]\d{4}[\-\s]?\d{5}|[6789]\d{2}[\-\s]?\d{3}[\-\s]?\d{4}|[6789]\d{9})|(?:0\d{2,4}[\-\s]?\d{6,8}))\b/g;
    if (phonePattern.test(sanitized)) {
      detectedTypes.add(PII_TYPES.PHONE);
      sanitized = sanitized.replace(phonePattern, '[REDACTED PHONE]');
    }

    // 5. Postal PIN Codes (6 digits with postal/PIN indicators)
    const pincodePattern = /\b(?:pin(?:\s*code)?|pincode|postal\s*code)?[\s:]*([1-9][0-9]{5})\b/gi;
    if (pincodePattern.test(sanitized)) {
      detectedTypes.add(PII_TYPES.PINCODE);
      sanitized = sanitized.replace(pincodePattern, '[REDACTED PINCODE]');
    }

    // 6. Explicit Residential / House / Flat Addresses
    const addressPattern = /\b(?:flat|house|plot|apartment|h\.?\s*no\.?|villa)\s*(?:no\.?|#)?\s*[a-z0-9\-\/]+/gi;
    if (addressPattern.test(sanitized)) {
      detectedTypes.add(PII_TYPES.ADDRESS);
      sanitized = sanitized.replace(addressPattern, '[REDACTED ADDRESS]');
    }

    const redactedTypes = Array.from(detectedTypes);

    return {
      hasPii: redactedTypes.length > 0,
      redactedTypes,
      sanitizedText: sanitized
    };
  }
}

export const piiRedactor = new PiiRedactorService();
export default piiRedactor;

