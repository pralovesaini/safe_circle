/**
 * Base AI Provider Abstract Interface
 * Enables interchangeable providers (Local NLP, ONNX Runtime, Hosted Gemini/HuggingFace)
 */
export class BaseAiProvider {
  constructor(name = 'BaseAiProvider') {
    this.name = name;
  }

  getName() {
    return this.name;
  }

  /**
   * Classify incident report text
   * @param {string} text
   * @returns {Promise<{ category: string, confidence: number, severity: string, explanation: string, needsHumanReview: boolean }>}
   */
  async classifyReport(text) {
    throw new Error('classifyReport() must be implemented by provider subclass');
  }

  /**
   * Detect spam in chat message
   * @param {string} text
   * @param {object} context
   * @returns {Promise<{ isSpam: boolean, spamScore: number, reason: string|null, needsModeratorReview: boolean }>}
   */
  async detectSpam(text, context = {}) {
    throw new Error('detectSpam() must be implemented by provider subclass');
  }
}

export default BaseAiProvider;

