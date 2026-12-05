import { LocalHinglishNlpProvider } from '../providers/localHinglishNlpProvider.js';

// Sliding window for per-user frequency and duplicate detection
// userId -> [{ text, timestamp }]
const messageHistory = new Map();

export class ChatSpamService {
  constructor(provider = null) {
    this.provider = provider || new LocalHinglishNlpProvider();
  }

  setProvider(provider) {
    this.provider = provider;
  }

  /**
   * Evaluate a chat message against spam, abuse, rate-limits, and emergency exemptions
   * @param {object} user - User document
   * @param {string} text - Message text
   * @returns {Promise<{ isSpam: boolean, spamScore: number, reason: string|null, needsModeratorReview: boolean, sanitizedText: string }>}
   */
  async evaluate(user, text) {
    const userId = user?._id ? user._id.toString() : 'anonymous';
    const now = Date.now();
    const trimmed = (text || '').trim();

    // 1. Length validation
    if (!trimmed) {
      throw new Error('Message cannot be empty.');
    }
    if (trimmed.length > 500) {
      throw new Error('Message exceeds the maximum limit of 500 characters.');
    }

    // 2. Temporary messaging restriction check
    if (user.messagingRestrictedUntil && new Date(user.messagingRestrictedUntil) > new Date(now)) {
      const remainingMin = Math.ceil((new Date(user.messagingRestrictedUntil) - now) / 60000);
      throw new Error(`Your messaging is temporarily restricted by moderators for another ${remainingMin} minute(s).`);
    }

    // 3. Sliding window lookup
    const history = messageHistory.get(userId) || [];
    const activeWindow = history.filter((entry) => now - entry.timestamp < 30000);

    // 4. Rate Limiting: Max 5 messages in 10 seconds
    const last10sCount = activeWindow.filter((entry) => now - entry.timestamp < 10000).length;
    if (last10sCount >= 5) {
      throw new Error('You are sending messages too quickly. Flooding detected, please wait a few seconds.');
    }

    // 5. Duplicate Detection within 30 seconds
    const isDuplicate = activeWindow.some((entry) => entry.text.toLowerCase() === trimmed.toLowerCase());
    if (isDuplicate) {
      throw new Error('Duplicate message detected. Please do not send identical messages repeatedly.');
    }

    // 6. Provider AI Evaluation (with emergency override safeguard)
    const aiResult = await this.provider.detectSpam(trimmed, { userId, role: user.role });

    // If classified as high-confidence spam, block transmission
    if (aiResult.isSpam) {
      throw new Error(`Message blocked: ${aiResult.reason || 'Flagged by anti-spam protections'}.`);
    }

    // Update user history in sliding window
    activeWindow.push({ text: trimmed, timestamp: now });
    messageHistory.set(userId, activeWindow);

    return {
      isSpam: false,
      spamScore: aiResult.spamScore,
      reason: aiResult.reason,
      needsModeratorReview: aiResult.needsModeratorReview,
      sanitizedText: trimmed
    };
  }
}

// Stale history cleanup every 60s
setInterval(() => {
  const cutoff = Date.now() - 60000;
  for (const [userId, records] of messageHistory.entries()) {
    const valid = records.filter((r) => r.timestamp > cutoff);
    if (valid.length === 0) messageHistory.delete(userId);
    else messageHistory.set(userId, valid);
  }
}, 60000).unref();

export const chatSpamService = new ChatSpamService();
export default chatSpamService;
