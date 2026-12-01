const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const validate = require('../middleware/validate');
const { verifyToken } = require('../middleware/auth');
const schemas = require('../utils/schemas');
const { login, me } = require('../controllers/auth.controller');

const router = Router();

// Brute-force protection for the login endpoint.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: { message: 'Too many login attempts. Try again in 15 minutes.' } },
});

router.post('/login', loginLimiter, validate({ body: schemas.login }), login);
router.get('/me', verifyToken, me);

module.exports = router;
