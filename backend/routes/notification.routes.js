const { Router } = require('express');
const validate = require('../middleware/validate');
const { verifyToken } = require('../middleware/auth');
const schemas = require('../utils/schemas');
const n = require('../controllers/notification.controller');

const router = Router();

router.use(verifyToken);

router.get('/', n.listNotifications);
router.post('/read-all', n.markAllRead);
router.get('/preferences', n.getPreferences);
router.patch('/preferences', validate({ body: schemas.notificationPrefs }), n.updatePreferences);
router.get('/chat-unread', n.chatUnread);
router.patch('/:id/read', n.markNotificationRead);

module.exports = router;
