const { Router } = require('express');
const validate = require('../middleware/validate');
const { verifyToken, requireProjectAccess, requireProjectAdmin } = require('../middleware/auth');
const { uploadFiles, MAX_FILES_PER_REQUEST } = require('../middleware/upload');
const schemas = require('../utils/schemas');
const projects = require('../controllers/project.controller');
const files = require('../controllers/file.controller');
const checklist = require('../controllers/checklist.controller');
const chat = require('../controllers/chat.controller');
const rateLimit = require('express-rate-limit');
const scopedModules = require('./scoped.routes');

const router = Router();

router.use(verifyToken);

// ---- Projects ----
// Create: admins of the target organisation (checked in the controller, the org is in the body).
router.get('/', validate({ query: schemas.projectListQuery }), projects.listProjects);
router.post('/', validate({ body: schemas.projectCreate }), projects.createProject);
router.get('/:id', requireProjectAccess, projects.getProject);
router.patch('/:id', requireProjectAccess, validate({ body: schemas.projectUpdate }), projects.updateProject);
router.delete('/:id', requireProjectAccess, projects.deleteProject); // org admins only (checked in controller)

// ---- Members (project admins = org admins + project managers) ----
router.get('/:id/candidates', requireProjectAccess, requireProjectAdmin, projects.listCandidates);
router.post('/:id/assign', requireProjectAccess, requireProjectAdmin, validate({ body: schemas.assign }), projects.assignUsers);
router.patch(
  '/:id/assign/:userId',
  requireProjectAccess,
  requireProjectAdmin,
  validate({ body: schemas.memberRole }),
  projects.setMemberRole
);
router.delete('/:id/assign/:userId', requireProjectAccess, requireProjectAdmin, projects.unassignUser);

// ---- Files (any type except executables) ----
router.get('/:id/files', requireProjectAccess, files.listFiles);
router.post('/:id/files', requireProjectAccess, uploadFiles.array('files', MAX_FILES_PER_REQUEST), files.uploadFiles);
router.get('/:id/files/:fileId/download', requireProjectAccess, files.downloadFile);
router.delete('/:id/files/:fileId', requireProjectAccess, files.deleteFile);

// ---- Checklist ----
router.get('/:id/checklist', requireProjectAccess, checklist.listItems);
router.post('/:id/checklist', requireProjectAccess, requireProjectAdmin, validate({ body: schemas.checklistItemCreate }), checklist.createItem);
router.patch('/:id/checklist/:itemId', requireProjectAccess, validate({ body: schemas.checklistItemUpdate }), checklist.updateItem);
router.delete('/:id/checklist/:itemId', requireProjectAccess, requireProjectAdmin, checklist.deleteItem);

// ---- Project chat (every project member; messages never leave their project) ----
const chatSendLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  keyGenerator: (req) => String(req.user?._id || req.ip),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: { message: 'You’re sending messages too quickly. Wait a moment and try again.' } },
});
router.get('/:id/chat/messages', requireProjectAccess, chat.listMessages);
router.post('/:id/chat/messages', requireProjectAccess, chatSendLimiter, validate({ body: schemas.chatMessageCreate }), chat.sendMessage);
router.get('/:id/chat/members', requireProjectAccess, chat.listChatMembers);
router.post('/:id/chat/read', requireProjectAccess, validate({ body: schemas.chatRead }), chat.markRead);

// ---- Tasks (Todo), meetings, notes, calendar events ----
router.use('/:id', scopedModules(requireProjectAccess));

module.exports = router;
