const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const validate = require('../middleware/validate');
const { verifyToken, requireOrgMember, requireOrgAdmin, requireOrgScope } = require('../middleware/auth');
const schemas = require('../utils/schemas');
const organisations = require('../controllers/organisation.controller');
const leads = require('../controllers/lead.controller');
const invitations = require('../controllers/invitation.controller');
const scopedModules = require('./scoped.routes');
const files = require('../controllers/file.controller');
const { uploadFiles, MAX_FILES_PER_REQUEST } = require('../middleware/upload');

const router = Router();

// Invitation emails cost reputation on the sending mailbox: cap how many an admin can send.
const invitationSendLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 40,
  keyGenerator: (req) => String(req.user?._id || req.ip),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: { message: 'Too many invitations sent in the last hour. Try again later.' } },
});

router.use(verifyToken);

// Only organisations the caller belongs to; anything else is a 404.
router.get('/', organisations.listOrganisations);
router.get('/:orgId', requireOrgMember, organisations.getOrganisation);
router.get('/:orgId/members', requireOrgAdmin, organisations.listMembers);

// ---- Lead tracker (organisation admins) ----
router.get('/:orgId/leads', requireOrgAdmin, leads.listLeads);
router.post('/:orgId/leads', requireOrgAdmin, validate({ body: schemas.leadCreate }), leads.createLead);
// Fixed paths before /:leadId so they are never read as a lead id.
router.post('/:orgId/leads/bulk-delete', requireOrgAdmin, validate({ body: schemas.leadBulkDelete }), leads.bulkDeleteLeads);
router.post('/:orgId/leads/import', requireOrgAdmin, validate({ body: schemas.leadImport }), leads.importLeads);
router.get('/:orgId/leads/:leadId', requireOrgAdmin, leads.getLead);
router.patch('/:orgId/leads/:leadId', requireOrgAdmin, validate({ body: schemas.leadUpdate }), leads.updateLead);
router.delete('/:orgId/leads/:leadId', requireOrgAdmin, leads.deleteLead);
router.post('/:orgId/leads/:leadId/notes', requireOrgAdmin, validate({ body: schemas.leadNote }), leads.addLeadNote);

// ---- Invitations (organisation admins) ----
router.get('/:orgId/invitations', requireOrgAdmin, invitations.listInvitations);
router.post('/:orgId/invitations', requireOrgAdmin, invitationSendLimiter, validate({ body: schemas.invitationCreate }), invitations.createInvitation);
router.post('/:orgId/invitations/:invitationId/resend', requireOrgAdmin, invitationSendLimiter, invitations.resendInvitation);
router.delete('/:orgId/invitations/:invitationId', requireOrgAdmin, invitations.revokeInvitation);

// ---- Organisation files (organisation admins; separate from every project's files) ----
router.get('/:orgId/files', requireOrgScope, files.listFiles);
router.post('/:orgId/files', requireOrgScope, uploadFiles.array('files', MAX_FILES_PER_REQUEST), files.uploadFiles);
router.get('/:orgId/files/:fileId/download', requireOrgScope, files.downloadFile);
router.delete('/:orgId/files/:fileId', requireOrgScope, files.deleteFile);

// ---- Organisation workspace: notes, calendar, meetings, todo (organisation admins) ----
router.use('/:orgId', scopedModules(requireOrgScope));

module.exports = router;
