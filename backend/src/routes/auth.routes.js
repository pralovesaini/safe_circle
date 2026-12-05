import { Router } from 'express';
import { register, login, getMe, logout } from '../controllers/auth.controller.js';
import { registerValidator, loginValidator } from '../validators/auth.validator.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { authenticateUser } from '../middleware/authenticateUser.js';
import { authRateLimiter } from '../middleware/rateLimiter.js';

const router = Router();

// Public Authentication Routes (with rate limiting)
router.post('/register', authRateLimiter, registerValidator, validateRequest, register);
router.post('/login', authRateLimiter, loginValidator, validateRequest, login);

// Protected Authentication Routes
router.get('/me', authenticateUser, getMe);
router.post('/logout', authenticateUser, logout);

export default router;

