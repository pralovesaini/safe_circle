/**
 * MongoDB Query Injection Sanitizer Middleware
 * Recursively removes keys starting with '$' or containing '.' from req.body, req.query, and req.params
 * to prevent NoSQL operator injection attacks (e.g., { "$gt": "" }).
 */

function sanitizeObject(obj) {
  if (!obj || typeof obj !== 'object') {
    return obj;
  }

  if (Array.isArray(obj)) {
    return obj.map(sanitizeObject);
  }

  const clean = {};
  for (const key of Object.keys(obj)) {
    // If key starts with '$' or contains '.', strip or ignore
    if (key.startsWith('$') || key.includes('.')) {
      continue;
    }
    clean[key] = sanitizeObject(obj[key]);
  }
  return clean;
}

export const mongoSanitize = (req, res, next) => {
  if (req.body) req.body = sanitizeObject(req.body);
  if (req.query) req.query = sanitizeObject(req.query);
  if (req.params) req.params = sanitizeObject(req.params);
  next();
};

export default mongoSanitize;

