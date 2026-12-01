const mongoose = require('mongoose');
const User = require('../models/User');
const Project = require('../models/Project');
const Organisation = require('../models/Organisation');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { verifyJwt } = require('../utils/token');
const { loadMembershipMap, adminOrgIds, orgAdminIds } = require('../utils/access');
const { touchProject } = require('../utils/members');

/**
 * Requires a valid `Authorization: Bearer <jwt>` header, loads req.user from the DB and the
 * user's active organisation memberships into req.memberships (Map orgId → 'admin' | 'user').
 * Roles always come from the database, never from the token or the request.
 */
const verifyToken = asyncHandler(async (req, _res, next) => {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) throw new ApiError(401, 'Authentication required');

  let payload;
  try {
    payload = verifyJwt(token);
  } catch {
    throw new ApiError(401, 'Your session has expired. Log in again.');
  }

  const user = await User.findById(payload.sub);
  if (!user) throw new ApiError(401, 'This account no longer exists');

  req.user = user;
  req.memberships = await loadMembershipMap(user._id);
  req.orgRole = (orgId) => (orgId ? req.memberships.get(String(orgId)) || null : null);
  req.adminOrgIds = adminOrgIds(req.memberships);
  next();
});

/** Passes when the user administers at least one organisation (used by Team & access). */
const requireAdmin = (req, _res, next) => {
  if (!req.adminOrgIds?.length) return next(new ApiError(403, 'Admin access required'));
  next();
};

async function loadOrganisation(id) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid organisation id');
  const organisation = await Organisation.findById(id);
  if (!organisation) throw new ApiError(404, 'Organisation not found');
  return organisation;
}

/** Organisation from :orgId; the user must be an active member. Sets req.organisation and req.organisationRole. */
const requireOrgMember = asyncHandler(async (req, _res, next) => {
  const role = req.orgRole(req.params.orgId);
  // Same 404 for "doesn't exist" and "not yours", so other organisations can't be discovered.
  if (!role) {
    if (!mongoose.isValidObjectId(req.params.orgId)) throw new ApiError(400, 'Invalid organisation id');
    throw new ApiError(404, 'Organisation not found');
  }
  req.organisation = await loadOrganisation(req.params.orgId);
  req.organisationRole = role;
  next();
});

/** Organisation from :orgId; the user must be one of its admins. */
const requireOrgAdmin = asyncHandler(async (req, _res, next) => {
  const role = req.orgRole(req.params.orgId);
  if (!role) {
    if (!mongoose.isValidObjectId(req.params.orgId)) throw new ApiError(400, 'Invalid organisation id');
    throw new ApiError(404, 'Organisation not found');
  }
  if (role !== 'admin') throw new ApiError(403, 'Only admins of this organisation can do that');
  req.organisation = await loadOrganisation(req.params.orgId);
  req.organisationRole = role;
  next();
});

/** The user's role on a project: 'admin', 'user' or null (no access). */
function projectRoleFor(req, project) {
  const orgRole = req.orgRole(project.organisation?._id || project.organisation);
  if (!orgRole) return null; // no active membership in the project's organisation → no access
  if (orgRole === 'admin') return 'admin'; // organisation admins manage every project in it
  if (!project.hasMember(req.user._id)) return null;
  return project.isManager(req.user._id) ? 'admin' : 'user';
}

/**
 * Loads the project from :id into req.project and the user's project role into req.projectRole.
 * Also sets req.scope so the shared task / meeting / note / event controllers work on this project.
 */
const requireProjectAccess = asyncHandler(async (req, _res, next) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid project id');

  const project = await Project.findById(id);
  if (!project) throw new ApiError(404, 'Project not found');

  const role = projectRoleFor(req, project);
  if (!role) throw new ApiError(403, 'You do not have access to this project');

  req.project = project;
  req.projectRole = role;
  req.scope = {
    kind: 'project',
    filter: { project: project._id },
    assign: { project: project._id, organisation: null },
    // People who can be assignees / attendees / participants: members plus the org's admins.
    memberIds: async () => [
      ...new Set([...project.assignedUsers.map(String), ...(await orgAdminIds(project.organisation))]),
    ],
    touch: () => touchProject(project._id),
  };
  next();
});

/** Project-level admin: organisation admins and project managers. Use after requireProjectAccess. */
const requireProjectAdmin = (req, _res, next) => {
  if (req.projectRole !== 'admin') return next(new ApiError(403, 'Only project admins can do that'));
  next();
};

/**
 * Organisation-level workspace (notes, calendar, meetings, todo, leads): organisation admins only.
 * Org-level records have `organisation` set and `project` null, so they never mix with project data.
 */
const requireOrgScope = [
  requireOrgAdmin,
  (req, _res, next) => {
    const orgId = req.organisation._id;
    req.scope = {
      kind: 'organisation',
      filter: { organisation: orgId, project: null },
      assign: { organisation: orgId, project: null },
      // Org-level items are only visible to org admins, so only they can be assigned.
      memberIds: () => orgAdminIds(orgId),
      touch: async () => {},
    };
    next();
  },
];

module.exports = {
  verifyToken,
  requireAdmin,
  requireOrgMember,
  requireOrgAdmin,
  requireOrgScope,
  requireProjectAccess,
  requireProjectAdmin,
  projectRoleFor,
};
