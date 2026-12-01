const { Router } = require('express');
const { verifyToken } = require('../middleware/auth');
const { listTemplates } = require('../controllers/checklist.controller');

const router = Router();

router.get('/', verifyToken, listTemplates);

module.exports = router;
