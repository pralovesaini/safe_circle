import { BaseAiProvider } from './baseProvider.js';
import { AI_INCIDENT_CATEGORIES, AI_SEVERITY_LEVELS } from '../constants.js';

/**
 * Multilingual Hinglish / Hindi / English Rule-Assisted NLP Provider
 * Highly optimized, deterministic, <10ms inference, zero external dependencies
 */
export class LocalHinglishNlpProvider extends BaseAiProvider {
  constructor() {
    super('LocalHinglishNlpProvider');

    // Category lexicon definitions across English, Hindi (Devanagari), Hinglish, and colloquial spellings
    this.categoryLexicon = {
      [AI_INCIDENT_CATEGORIES.EMERGENCY_RELATED]: {
        keywords: [
          // English
          'emergency', 'accident', 'fire', 'blast', 'explosion', 'ambulance', 'bleeding', 'blood',
          'unconscious', 'casualty', 'fatal', 'choking', 'heart attack', 'collision', 'crash',
          'urgent help', 'pedestrian hit', 'hit a pedestrian', 'speeding car hit', 'car hit',
          // Hindi Devanagari
          'आग', 'दुर्घटना', 'एक्सीडेंट', 'खून', 'बेहोश', 'एंबुलेंस', 'धमाका', 'विस्फोट', 'बचाओ',
          'आपातकालीन', 'गंभीर', 'तुरंत',
          // Hinglish & variations
          'aag', 'aag lag', 'accident', 'akcident', 'takkar', 'khoon', 'behosh', 'ambulance',
          'bachao', 'jaldi aao', 'blast', 'gir gaya', 'sir phoot gaya', 'urgent madad', 'emergency h',
          'plz help', 'mar gaya', 'chot lagi'
        ],
        weight: 1.4
      },
      [AI_INCIDENT_CATEGORIES.HARASSMENT]: {
        keywords: [
          // English
          'harassment', 'harassing', 'stalking', 'stalker', 'eve teasing', 'catcalling', 'molestation',
          'assault', 'followed me', 'chasing', 'threatened', 'abusive group', 'inappropriate touching',
          // Hindi Devanagari
          'छेड़खानी', 'पीछा', 'बदतमीजी', 'धमकी', 'उत्पीड़न', 'घूरना', 'छेड़छाड़', 'गाली गलौज',
          // Hinglish & variations
          'chhedkhani', 'chedkani', 'chhed rahe', 'picha kar raha', 'peecha', 'badtameezi', 'dhamki',
          'ghoor raha', 'ladke comment', 'eve teasing', 'gande comment', 'touch kiya', 'chhedna',
          'dar lag raha', 'manchale', 'seeti bajana'
        ],
        weight: 1.3
      },
      [AI_INCIDENT_CATEGORIES.INFRASTRUCTURE]: {
        keywords: [
          // English
          'streetlight', 'street light', 'light', 'pothole', 'drainage', 'manhole', 'broken road',
          'waterlogging', 'wire', 'electric pole', 'transformer', 'trench', 'leakage', 'footpath',
          'traffic light', 'dark stretch', 'cables', 'pipe burst',
          // Hindi Devanagari
          'सड़क', 'लाइट', 'बत्ती', 'गड्ढा', 'बिजली', 'तार', 'पानी भरा', 'खंभा', 'नाली', 'फुटपाथ',
          'ट्रांसफार्मर', 'अंधेरा',
          // Hinglish & variations
          'light kharab', 'batti gul', 'streetlight band', 'gaddha', 'gadhe', 'sadak tooti',
          'wire toota', 'taar', 'bijli ka wire', 'current', 'transformer', 'manhole khula',
          'water leakage', 'paani bhara', 'andhera hai', 'pitch dark', 'khamba gir gaya'
        ],
        weight: 1.1
      },
      [AI_INCIDENT_CATEGORIES.PUBLIC_SAFETY]: {
        keywords: [
          // English
          'suspicious', 'theft', 'stolen', 'robbery', 'burglary', 'drinking in public', 'drugs',
          'gang', 'loitering', 'weapon', 'fight', 'brawl', 'snatching', 'chain snatching', 'pickpocket',
          // Hindi Devanagari
          'चोरी', 'शराब', 'लूट', 'झगड़ा', 'मारपीट', 'संदिग्ध', 'हथियार', 'नशा', 'छीना झपटी', 'गुंडागर्दी',
          // Hinglish & variations
          'chori', 'chori ho gayi', 'sharab', 'daru pee rahe', 'nasha', 'loot liya', 'snatching',
          'chain snatch', 'jhagda', 'marpeet', 'gundagardi', 'ladai', 'suspicious log', 'loitering',
          'chaku', 'danda', 'wallet gayab'
        ],
        weight: 1.1
      }
    };

    // Severity indicator lexicons
    this.criticalTriggers = [
      'fire', 'blast', 'explosion', 'bleeding', 'blood', 'unconscious', 'fatal', 'killing', 'dead',
      'aag lag', 'khoon beh', 'behosh', 'mar jayega', 'aag lagi', 'bomb', 'gun', 'bandook'
    ];

    this.highTriggers = [
      'accident', 'stalking', 'chasing', 'assault', 'live wire', 'weapon', 'chhedkhani',
      'takkar', 'wire toota', 'bijli ka taar', 'chaku', 'dhamki', 'loot', 'chain snatching'
    ];

    this.lowTriggers = [
      'flickering', 'garbage', 'faint sound', 'slow water', 'pothole small', 'kachra', 'minor',
      'halka', 'chota gaddha'
    ];
  }

  /**
   * Preprocess and normalize multilingual text
   */
  normalizeText(text) {
    return (text || '')
      .toLowerCase()
      .replace(/[^\w\s\u0900-\u097F]/gi, ' ') // Keep alphanumeric & Devanagari
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Classify incident report
   */
  async classifyReport(text) {
    const startMs = Date.now();
    const normalized = this.normalizeText(text);

    if (!normalized || normalized.length < 5) {
      return {
        category: AI_INCIDENT_CATEGORIES.OTHER,
        confidence: 0.3,
        severity: AI_SEVERITY_LEVELS.LOW,
        explanation: 'Text contains insufficient descriptive detail for high-confidence classification.',
        needsHumanReview: true,
        latencyMs: Date.now() - startMs
      };
    }

    const scores = {
      [AI_INCIDENT_CATEGORIES.EMERGENCY_RELATED]: 0,
      [AI_INCIDENT_CATEGORIES.HARASSMENT]: 0,
      [AI_INCIDENT_CATEGORIES.INFRASTRUCTURE]: 0,
      [AI_INCIDENT_CATEGORIES.PUBLIC_SAFETY]: 0,
      [AI_INCIDENT_CATEGORIES.OTHER]: 0.15
    };

    const matchedKeywords = [];

    // Calculate match scores using keyword occurrence and category weighting
    for (const [cat, config] of Object.entries(this.categoryLexicon)) {
      for (const kw of config.keywords) {
        if (normalized.includes(kw)) {
          scores[cat] += config.weight;
          matchedKeywords.push(kw);
        }
      }
    }

    // Determine category with highest score
    let bestCategory = AI_INCIDENT_CATEGORIES.OTHER;
    let maxScore = 0;

    for (const [cat, score] of Object.entries(scores)) {
      if (score > maxScore) {
        maxScore = score;
        bestCategory = cat;
      }
    }

    // Compute normalized confidence (bounded between 0.35 and 0.96)
    let confidence = 0.4;
    if (maxScore > 0.15) {
      confidence = Math.min(0.96, Math.max(0.65, 0.55 + maxScore * 0.12));
    }
    confidence = Math.round(confidence * 100) / 100;

    // Determine Severity
    let severity = AI_SEVERITY_LEVELS.MEDIUM;
    if (this.criticalTriggers.some((t) => normalized.includes(t))) {
      severity = AI_SEVERITY_LEVELS.CRITICAL;
    } else if (this.highTriggers.some((t) => normalized.includes(t)) || bestCategory === AI_INCIDENT_CATEGORIES.HARASSMENT) {
      severity = AI_SEVERITY_LEVELS.HIGH;
    } else if (this.lowTriggers.some((t) => normalized.includes(t))) {
      severity = AI_SEVERITY_LEVELS.LOW;
    } else if (bestCategory === AI_INCIDENT_CATEGORIES.INFRASTRUCTURE || bestCategory === AI_INCIDENT_CATEGORIES.OTHER) {
      severity = AI_SEVERITY_LEVELS.LOW;
    }

    // Explanation formulation
    let explanation = `Classified as ${bestCategory} based on matched indicators.`;
    if (matchedKeywords.length > 0) {
      const topMatches = [...new Set(matchedKeywords)].slice(0, 3).join(', ');
      explanation = `Identified safety signals [${topMatches}] indicating ${bestCategory.toLowerCase().replace('_', ' ')} incident.`;
    }

    // Needs human review if confidence < 0.70 or severity is High/Critical
    const needsHumanReview = confidence < 0.7 || severity === AI_SEVERITY_LEVELS.HIGH || severity === AI_SEVERITY_LEVELS.CRITICAL;

    return {
      category: bestCategory,
      confidence,
      severity,
      explanation,
      needsHumanReview,
      latencyMs: Date.now() - startMs
    };
  }

  /**
   * Detect spam in chat message while protecting legitimate emergencies
   */
  async detectSpam(text, context = {}) {
    const normalized = (text || '').toLowerCase().trim();

    // 1. EMERGENCY OVERRIDE GUARD: Never block legitimate emergency messages!
    const isEmergency = [
      'help', 'accident', 'aag', 'bachao', 'fire', 'ambulance', 'police', 'urgent', 'chori', 'chhed'
    ].some((w) => normalized.includes(w));

    if (isEmergency && normalized.length < 250) {
      return {
        isSpam: false,
        spamScore: 0.05,
        reason: null,
        needsModeratorReview: false
      };
    }

    let spamScore = 0;
    const reasons = [];

    // Length check
    if (normalized.length > 450) {
      spamScore += 0.4;
      reasons.push('Message length abnormally high');
    }

    // Repeated characters check (e.g., "heeeeyyyyyy", "!!!!!")
    if (/(.)\1{5,}/.test(normalized)) {
      spamScore += 0.35;
      reasons.push('Repeated character flooding');
    }

    // URL checks
    const urlMatches = normalized.match(/https?:\/\/[^\s]+/g) || [];
    if (urlMatches.length > 0) {
      spamScore += 0.5;
      reasons.push('Contains promotional or unverified external web links');
    }

    // Promotional / Scam triggers
    const scamPatterns = [
      /crypto/i, /free\s+money/i, /earn\s+daily/i, /whatsapp\s+me/i, /telegram/i,
      /lottery/i, /invest/i, /guaranteed\s+returns/i, /guaranteed\s+profit/i, /click\s+here/i, /work\s+from\s+home/i
    ];
    for (const pat of scamPatterns) {
      if (pat.test(normalized)) {
        spamScore += 0.8;
        reasons.push('Prohibited spam or scam phrase detected');
        break;
      }
    }

    // Abusive triggers
    const abusivePatterns = [
      /bkl/i, /chutiya/i, /gandu/i, /harami/i, /bastard/i, /idiot/i
    ];
    for (const pat of abusivePatterns) {
      if (pat.test(normalized)) {
        spamScore += 0.5;
        reasons.push('Contains inappropriate or abusive language');
        break;
      }
    }

    const finalScore = Math.min(1.0, Math.round(spamScore * 100) / 100);
    const isSpam = finalScore >= 0.7;
    const needsModeratorReview = finalScore >= 0.45;

    return {
      isSpam,
      spamScore: finalScore,
      reason: reasons.length > 0 ? reasons.join('; ') : null,
      needsModeratorReview
    };
  }
}

export default LocalHinglishNlpProvider;
