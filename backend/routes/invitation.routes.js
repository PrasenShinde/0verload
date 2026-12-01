const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const validate = require('../middleware/validate');
const { verifyToken } = require('../middleware/auth');
const schemas = require('../utils/schemas');
const invitations = require('../controllers/invitation.controller');

const router = Router();

// Token lookups are public, so slow down anyone trying to guess tokens.
const inviteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: { message: 'Too many attempts. Try again in a few minutes.' } },
});

router.use(inviteLimiter);
router.get('/:token', invitations.previewInvitation);
router.post('/:token/accept', verifyToken, invitations.acceptInvitation);
router.post('/:token/register', validate({ body: schemas.acceptNewAccount }), invitations.registerAndAccept);

module.exports = router;
