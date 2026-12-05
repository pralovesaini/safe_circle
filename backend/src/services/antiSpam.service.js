/**
 * SafeCircle Anti-Spam & Moderation Engine
 * Privacy-first, deterministic & AI-augmented guardrails
 */

// In-memory sliding window for rate limiting and duplicate detection
const recentUserMessages = new Map(); // userId -> [{ text, timestamp }]

const SPAM_PHRASES = [
  /free\s+money/i,
  /click\s+here\s+to\s+win/i,
  /urgent\s+wire\s+transfer/i,
  /crypto\s+giveaway/i,
  /whatsapp\s+me\s+at\s+\+?[0-9]+/i,
  /lottery\s+prize/i,
  /guaranteed\s+profit/i,
  /telegram\s+channel\s+join/i,
  /send\s+otp\s+to/i
];

/**
 * AI Spam Detection Integration Point
 * Hook for Scikit-learn / MuRIL / Transformer model microservice or embedded inference.
 * Flags spam probability without permanently banning users automatically.
 */
export const evaluateAiSpam = async (text) => {
  // Deterministic NLP heuristic simulation for project evaluation
  let spamScore = 0;

  // Check uppercase ratio
  const letters = text.replace(/[^a-zA-Z]/g, '');
  if (letters.length > 10) {
    const caps = letters.replace(/[^A-Z]/g, '').length;
    if (caps / letters.length > 0.7) spamScore += 0.35;
  }

  // Check URL density
  const urls = text.match(/https?:\/\/[^\s]+/g) || [];
  if (urls.length > 1) spamScore += 0.4;

  // Check repeated characters
  if (/(.)\1{4,}/.test(text)) spamScore += 0.3;

  // Check known spam phrases
  for (const pattern of SPAM_PHRASES) {
    if (pattern.test(text)) {
      spamScore += 0.5;
      break;
    }
  }

  const finalScore = Math.min(1.0, Math.round(spamScore * 100) / 100);

  return {
    isSpam: finalScore >= 0.75,
    score: finalScore,
    reason: finalScore >= 0.75 ? 'AI classified message as high-confidence spam' : null
  };
};

/**
 * Validate message against anti-spam and moderation guardrails
 * Throws an Error with friendly reason if violation occurs
 */
export const validateOutgoingMessage = async (user, text) => {
  const userId = user._id.toString();
  const now = Date.now();

  // 1. Temporary restriction check
  if (user.messagingRestrictedUntil && new Date(user.messagingRestrictedUntil) > new Date(now)) {
    const remainingMin = Math.ceil((new Date(user.messagingRestrictedUntil) - now) / 60000);
    throw new Error(`Your messaging is temporarily restricted by moderators for another ${remainingMin} minute(s).`);
  }

  // 2. Length check
  const trimmed = (text || '').trim();
  if (!trimmed) {
    throw new Error('Message cannot be empty.');
  }
  if (trimmed.length > 500) {
    throw new Error('Message exceeds the maximum limit of 500 characters.');
  }

  // Retrieve user message history in current sliding window
  const userHistory = recentUserMessages.get(userId) || [];
  // Keep only records within last 30 seconds
  const activeWindow = userHistory.filter((entry) => now - entry.timestamp < 30000);

  // 3. Per-user Rate Limiting (max 5 messages within 10 seconds)
  const last10SecCount = activeWindow.filter((entry) => now - entry.timestamp < 10000).length;
  if (last10SecCount >= 5) {
    throw new Error('You are sending messages too quickly. Please wait a few seconds before trying again.');
  }

  // 4. Duplicate Message Detection (identical message within 30 seconds)
  const isDuplicate = activeWindow.some((entry) => entry.text.toLowerCase() === trimmed.toLowerCase());
  if (isDuplicate) {
    throw new Error('Duplicate message detected. Please avoid sending the same message repeatedly.');
  }

  // 5. Keyword Spam Detection
  for (const pattern of SPAM_PHRASES) {
    if (pattern.test(trimmed)) {
      throw new Error('Your message contains prohibited spam or scam phrases.');
    }
  }

  // 6. AI Spam Integration Point Evaluation
  const aiResult = await evaluateAiSpam(trimmed);
  if (aiResult.isSpam) {
    throw new Error('Your message was flagged by anti-spam protections. Please rephrase your message.');
  }

  // Record this message in sliding window
  activeWindow.push({ text: trimmed, timestamp: now });
  recentUserMessages.set(userId, activeWindow);

  return {
    sanitizedText: trimmed,
    aiSpamScore: aiResult.score
  };
};

/**
 * Clean up stale rate-limit memory periodically
 */
setInterval(() => {
  const cutoff = Date.now() - 60000;
  for (const [userId, records] of recentUserMessages.entries()) {
    const valid = records.filter((r) => r.timestamp > cutoff);
    if (valid.length === 0) {
      recentUserMessages.delete(userId);
    } else {
      recentUserMessages.set(userId, valid);
    }
  }
}, 60000).unref();

