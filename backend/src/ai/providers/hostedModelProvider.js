import { BaseAiProvider } from './baseProvider.js';
import { LocalHinglishNlpProvider } from './localHinglishNlpProvider.js';
import { ALL_AI_CATEGORIES, ALL_AI_SEVERITIES } from '../constants.js';

/**
 * Hosted Model Provider Adapter
 * Connects to external model APIs (Hugging Face / Gemini / Custom REST)
 * Implements strict timeouts and automatic graceful fallback to LocalHinglishNlpProvider
 */
export class HostedModelProvider extends BaseAiProvider {
  constructor(options = {}) {
    super('HostedModelProvider');
    this.apiKey = options.apiKey || process.env.AI_PROVIDER_API_KEY || null;
    this.endpoint = options.endpoint || process.env.AI_PROVIDER_ENDPOINT || null;
    this.timeoutMs = options.timeoutMs || 2500;
    this.fallbackProvider = new LocalHinglishNlpProvider();
  }

  async classifyReport(text) {
    // If no API key or endpoint configured, seamlessly use local engine
    if (!this.apiKey || !this.endpoint) {
      return this.fallbackProvider.classifyReport(text);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(this.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`
        },
        body: JSON.stringify({
          task: 'incident_classification',
          text,
          allowedCategories: ALL_AI_CATEGORIES,
          allowedSeverities: ALL_AI_SEVERITIES
        }),
        signal: controller.signal
      });

      clearTimeout(timeout);

      if (!response.ok) {
        throw new Error(`Hosted AI provider responded with status ${response.status}`);
      }

      const data = await response.json();

      // Validate schema
      if (
        data &&
        ALL_AI_CATEGORIES.includes(data.category) &&
        typeof data.confidence === 'number'
      ) {
        return {
          category: data.category,
          confidence: Math.min(1.0, Math.max(0.0, data.confidence)),
          severity: ALL_AI_SEVERITIES.includes(data.severity) ? data.severity : 'MEDIUM',
          explanation: data.explanation || 'Classified by hosted inference model.',
          needsHumanReview: !!data.needsHumanReview,
          provider: 'HostedModelProvider'
        };
      }

      // If invalid response structure, fallback
      return this.fallbackProvider.classifyReport(text);
    } catch (err) {
      clearTimeout(timeout);
      // Graceful fallback to local engine on timeout or network error
      const fallbackResult = await this.fallbackProvider.classifyReport(text);
      fallbackResult.fallbackReason = err.name === 'AbortError' ? 'Hosted AI timeout' : err.message;
      return fallbackResult;
    }
  }

  async detectSpam(text, context = {}) {
    if (!this.apiKey || !this.endpoint) {
      return this.fallbackProvider.detectSpam(text, context);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(this.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`
        },
        body: JSON.stringify({ task: 'chat_spam_detection', text }),
        signal: controller.signal
      });

      clearTimeout(timeout);
      if (!response.ok) throw new Error(`Status ${response.status}`);
      const data = await response.json();
      return {
        isSpam: !!data.isSpam,
        spamScore: Number(data.spamScore) || 0,
        reason: data.reason || null,
        needsModeratorReview: !!data.needsModeratorReview
      };
    } catch (err) {
      clearTimeout(timeout);
      return this.fallbackProvider.detectSpam(text, context);
    }
  }
}

export default HostedModelProvider;

