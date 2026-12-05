/**
 * Pure JavaScript Multilingual Text Similarity Service
 * Evaluates semantic and syntactic overlap across English, Hindi & Hinglish
 * Uses Character N-grams, Word Tokens, Cosine Similarity & Jaccard Overlap
 * Ensures reports are NOT marked as duplicates based only on common civic words (e.g. "road", "cross")
 */

const STOPWORDS = new Set([
  // English
  'the', 'is', 'at', 'which', 'on', 'a', 'an', 'and', 'or', 'in', 'of', 'for', 'to', 'from',
  'by', 'with', 'about', 'as', 'into', 'like', 'through', 'after', 'over', 'between', 'out',
  'against', 'during', 'without', 'before', 'under', 'around', 'among', 'it', 'this', 'that',
  'there', 'their', 'they', 'we', 'i', 'you', 'he', 'she', 'was', 'were', 'been', 'being',
  'have', 'has', 'had', 'do', 'does', 'did', 'very', 'just', 'so', 'can', 'will',
  // Hindi & Hinglish
  'hai', 'hain', 'ho', 'gaya', 'gayi', 'gaye', 'raha', 'rahe', 'rahi', 'tha', 'thi', 'the',
  'ke', 'ki', 'ko', 'ka', 'se', 'me', 'mein', 'par', 'pe', 'aur', 'bhi', 'to', 'toh', 'ye',
  'yeh', 'wo', 'woh', 'kuch', 'koi', 'hum', 'aap', 'mera', 'meri', 'mere', 'apna', 'apni',
  'kar', 'karna', 'karke', 'diya', 'liye', 'baad', 'saath', 'wala', 'wali', 'wale', 'hua', 'hui'
]);

// Generic civic location nouns that frequently appear in address references
const CIVIC_LOCATION_WORDS = new Set([
  'road', 'street', 'cross', 'main', 'near', 'junction', 'corner', 'lane',
  'nagar', 'circle', 'area', 'block', 'layout', 'paas', 'sadak', 'marg'
]);

export class TextSimilarityService {
  /**
   * Normalize and tokenize text
   */
  tokenize(text) {
    if (!text || typeof text !== 'string') return [];
    return text
      .toLowerCase()
      .replace(/[^\w\s\u0900-\u097F]/gi, ' ') // Preserve alphanumeric and Devanagari
      .replace(/\s+/g, ' ')
      .trim()
      .split(' ')
      .filter((token) => token.length > 1);
  }

  /**
   * Filter out functional stopwords
   */
  filterContentWords(tokens) {
    return tokens.filter((t) => !STOPWORDS.has(t) && t.length > 2);
  }

  /**
   * Extract character n-grams (3-grams)
   */
  getCharNgrams(text, n = 3) {
    const clean = text.toLowerCase().replace(/\s+/g, ' ').trim();
    if (clean.length < n) return [clean];
    const ngrams = [];
    for (let i = 0; i <= clean.length - n; i++) {
      ngrams.push(clean.substring(i, i + n));
    }
    return ngrams;
  }

  /**
   * Extract word bi-grams
   */
  getWordBigrams(tokens) {
    if (tokens.length < 2) return [];
    const bigrams = [];
    for (let i = 0; i < tokens.length - 1; i++) {
      bigrams.push(`${tokens[i]}_${tokens[i + 1]}`);
    }
    return bigrams;
  }

  /**
   * Build term frequency map
   */
  buildTermFrequency(items) {
    const tf = new Map();
    for (const item of items) {
      tf.set(item, (tf.get(item) || 0) + 1);
    }
    return tf;
  }

  /**
   * Compute Vector Cosine Similarity
   */
  cosineSimilarity(tf1, tf2) {
    let dotProduct = 0;
    let norm1 = 0;
    let norm2 = 0;

    for (const count of tf1.values()) {
      norm1 += count * count;
    }
    for (const count of tf2.values()) {
      norm2 += count * count;
    }

    if (norm1 === 0 || norm2 === 0) return 0;

    for (const [term, count1] of tf1.entries()) {
      const count2 = tf2.get(term) || 0;
      dotProduct += count1 * count2;
    }

    return dotProduct / (Math.sqrt(norm1) * Math.sqrt(norm2));
  }

  /**
   * Compute Jaccard Similarity on Sets
   */
  jaccardSimilarity(set1, set2) {
    if (set1.size === 0 && set2.size === 0) return 1.0;
    if (set1.size === 0 || set2.size === 0) return 0.0;

    let intersectionCount = 0;
    for (const item of set1) {
      if (set2.has(item)) {
        intersectionCount++;
      }
    }

    const unionCount = set1.size + set2.size - intersectionCount;
    return unionCount === 0 ? 0 : intersectionCount / unionCount;
  }

  /**
   * Calculate multi-dimensional text similarity
   * @param {string} text1 - First report text
   * @param {string} text2 - Second report text
   * @returns {number} Normalized similarity in range [0.0, 1.0]
   */
  calculateSimilarity(text1, text2) {
    if (!text1 || !text2) return 0;
    const t1 = text1.trim();
    const t2 = text2.trim();
    if (t1.toLowerCase() === t2.toLowerCase()) return 1.0;

    const tokens1 = this.tokenize(t1);
    const tokens2 = this.tokenize(t2);

    const contentWords1 = this.filterContentWords(tokens1);
    const contentWords2 = this.filterContentWords(tokens2);

    const effectiveWords1 = contentWords1.length > 0 ? contentWords1 : tokens1;
    const effectiveWords2 = contentWords2.length > 0 ? contentWords2 : tokens2;

    const setWords1 = new Set(effectiveWords1);
    const setWords2 = new Set(effectiveWords2);

    // 1. Check common content words
    const commonWords = [];
    const nonLocationCommonWords = [];

    for (const w of setWords1) {
      if (setWords2.has(w)) {
        commonWords.push(w);
        if (!CIVIC_LOCATION_WORDS.has(w)) {
          nonLocationCommonWords.push(w);
        }
      }
    }

    // False Positive Guard: If common words are exclusively generic civic words (e.g. "road", "main")
    // and zero incident-specific descriptive terms match, reject duplicate similarity
    if (nonLocationCommonWords.length === 0 && setWords1.size >= 3 && setWords2.size >= 3) {
      return 0.12;
    }

    // 2. Character 3-gram Cosine Similarity
    const char3Grams1 = this.getCharNgrams(t1, 3);
    const char3Grams2 = this.getCharNgrams(t2, 3);
    const tfChar1 = this.buildTermFrequency(char3Grams1);
    const tfChar2 = this.buildTermFrequency(char3Grams2);
    const charCosine = this.cosineSimilarity(tfChar1, tfChar2);

    // 3. Word Token Cosine Similarity
    const tfWord1 = this.buildTermFrequency(effectiveWords1);
    const tfWord2 = this.buildTermFrequency(effectiveWords2);
    const wordCosine = this.cosineSimilarity(tfWord1, tfWord2);

    // 4. Word Bi-gram Overlap (phrasal context)
    const bigrams1 = new Set(this.getWordBigrams(effectiveWords1));
    const bigrams2 = new Set(this.getWordBigrams(effectiveWords2));
    const bigramJaccard = this.jaccardSimilarity(bigrams1, bigrams2);

    // 5. Content Word Jaccard Overlap
    const wordJaccard = this.jaccardSimilarity(setWords1, setWords2);

    // Weighted composite text score
    const compositeScore = (
      charCosine * 0.45 +
      wordCosine * 0.35 +
      wordJaccard * 0.15 +
      bigramJaccard * 0.05
    );

    return Math.round(Math.min(1.0, Math.max(0.0, compositeScore)) * 100) / 100;
  }
}

export const textSimilarityService = new TextSimilarityService();
export default textSimilarityService;
