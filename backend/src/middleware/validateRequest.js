import { validationResult } from 'express-validator';

/**
 * Middleware that checks express-validator results.
 * If validation fails, returns 400 Bad Request with formatted error details.
 */
export const validateRequest = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: errors.array().map((err) => ({
        field: err.path || err.param,
        message: err.msg
      }))
    });
  }
  next();
};

