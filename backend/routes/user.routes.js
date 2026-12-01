const { Router } = require('express');
const validate = require('../middleware/validate');
const { verifyToken, requireAdmin } = require('../middleware/auth');
const schemas = require('../utils/schemas');
const { listUsers, createUser, updateUser, deleteUser } = require('../controllers/user.controller');

const router = Router();

router.use(verifyToken, requireAdmin);

router.get('/', listUsers);
router.post('/', validate({ body: schemas.userCreate }), createUser);
router.patch('/:id', validate({ body: schemas.userUpdate }), updateUser);
router.delete('/:id', deleteUser);

module.exports = router;
