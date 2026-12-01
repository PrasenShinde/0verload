const mongoose = require('mongoose');
const User = require('../models/User');
const Project = require('../models/Project');
const Task = require('../models/Task');
const Meeting = require('../models/Meeting');
const CalendarEvent = require('../models/CalendarEvent');
const Membership = require('../models/Membership');
const Invitation = require('../models/Invitation');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { syncUserLegacyFields, wouldLeaveNoAdmin } = require('../utils/access');

/*
 * Team & access. Every admin only ever sees and changes people *inside organisations they administer*:
 * - listing shows members of those organisations, with only those memberships and projects;
 * - roles can be changed only in those organisations;
 * - account details (name, email, password) and full deletion are allowed only when the person belongs
 *   to no other organisation — otherwise an admin of one organisation could take over an admin of another.
 */

const ORG_FIELDS = 'name slug order theme';

/** Builds the JSON for users as seen by this admin. */
async function present(req, users) {
  const adminOrgs = req.adminOrgIds;
  const ids = users.map((u) => u._id);
  const [memberships, allMemberships, projects] = await Promise.all([
    Membership.find({ user: { $in: ids }, organisation: { $in: adminOrgs } })
      .populate('organisation', ORG_FIELDS)
      .lean(),
    Membership.find({ user: { $in: ids } }).select('user organisation').lean(),
    Project.find({ assignedUsers: { $in: ids }, organisation: { $in: adminOrgs } })
      .select('name organisation assignedUsers managers')
      .populate('organisation', ORG_FIELDS)
      .sort({ name: 1 })
      .lean(),
  ]);
  const adminSet = new Set(adminOrgs);

  return users.map((u) => {
    const uid = String(u._id);
    const mine = memberships
      .filter((m) => String(m.user) === uid && m.organisation)
      .sort((a, b) => (a.organisation.order ?? 0) - (b.organisation.order ?? 0));
    const everywhere = allMemberships.filter((m) => String(m.user) === uid);
    const json = u.toJSON();
    json.memberships = mine.map((m) => ({ organisation: m.organisation, role: m.role, status: m.status }));
    // Legacy fields, scoped to what this admin can see.
    json.organisations = mine.filter((m) => m.status === 'active').map((m) => m.organisation);
    json.role = mine.some((m) => m.role === 'admin' && m.status === 'active') ? 'admin' : 'user';
    json.projects = projects
      .filter((p) => p.assignedUsers.some((id) => String(id) === uid))
      .map((p) => ({
        _id: p._id,
        name: p.name,
        organisation: p.organisation,
        projectRole: (p.managers || []).some((id) => String(id) === uid) ? 'admin' : 'user',
      }));
    json.isSelf = uid === String(req.user._id);
    // Can this admin change the account itself (name/email/password) or delete it outright?
    json.manageable = json.isSelf || everywhere.every((m) => adminSet.has(String(m.organisation)));
    return json;
  });
}

async function loadUser(req, id) {
  const user = await User.findById(id);
  if (!user) throw new ApiError(404, 'User not found');
  const [json] = await present(req, [user]);
  return json;
}

/** Desired memberships for the caller's admin orgs, from the new or the legacy request shape. */
function desiredMemberships(req, body, current = []) {
  if (body.memberships) return body.memberships;
  if (body.organisations === undefined && body.role === undefined) return null;
  const orgs = body.organisations ?? current.map((m) => String(m.organisation));
  return orgs.map((organisation) => {
    const existing = current.find((m) => String(m.organisation) === String(organisation));
    return { organisation: String(organisation), role: body.role ?? existing?.role ?? 'user' };
  });
}

function assertAdminOf(req, orgIds) {
  const allowed = new Set(req.adminOrgIds);
  const outside = orgIds.filter((id) => !allowed.has(String(id)));
  if (outside.length) throw new ApiError(403, 'You can only manage access in organisations you administer');
}

/** Removes a user from one organisation: membership, project access and assignments there. */
async function removeFromOrganisation(userId, organisationId) {
  const projectIds = (await Project.find({ organisation: organisationId }).select('_id').lean()).map((p) => p._id);
  await Promise.all([
    Membership.deleteOne({ user: userId, organisation: organisationId }),
    Project.updateMany({ _id: { $in: projectIds } }, { $pull: { assignedUsers: userId, managers: userId } }),
    Task.updateMany(
      { $or: [{ project: { $in: projectIds } }, { organisation: organisationId }], assignee: userId },
      { $set: { assignee: null } }
    ),
  ]);
}

/**
 * Applies `desired` ([{ organisation, role }]) to the user's memberships in the caller's admin orgs:
 * adds, re-roles and removes. Memberships in other organisations are never touched.
 */
async function applyMemberships(req, userId, desired) {
  assertAdminOf(req, desired.map((m) => m.organisation));
  const isSelf = String(userId) === String(req.user._id);
  const current = await Membership.find({ user: userId, organisation: { $in: req.adminOrgIds } });

  for (const orgId of req.adminOrgIds) {
    const want = desired.find((m) => String(m.organisation) === orgId);
    const have = current.find((m) => String(m.organisation) === orgId);
    const losingAdmin = have?.role === 'admin' && have.status === 'active' && (!want || want.role !== 'admin');

    if (losingAdmin && isSelf) throw new ApiError(400, 'You cannot remove your own admin role');
    if (losingAdmin && (await wouldLeaveNoAdmin(orgId, [userId]))) {
      throw new ApiError(400, 'Every organisation needs at least one admin. Make someone else an admin first.');
    }

    if (want && !have) {
      await Membership.create({ user: userId, organisation: orgId, role: want.role, status: 'active', addedBy: req.user._id });
    } else if (want && have) {
      have.role = want.role;
      have.status = 'active';
      await have.save();
    } else if (!want && have) {
      await removeFromOrganisation(userId, orgId);
    }
  }
}

/**
 * Makes the user's project access, *within the caller's admin orgs*, exactly `projectIds`.
 * Projects in other organisations are left alone. Joining a project adds a user membership in its org.
 */
async function syncProjectAccess(req, userId, projectIds) {
  const unique = [...new Set(projectIds.map(String))];
  const found = await Project.find({ _id: { $in: unique } }).select('organisation');
  if (found.length !== unique.length) throw new ApiError(400, 'One or more projects do not exist');
  assertAdminOf(req, found.map((p) => p.organisation));

  const scope = { organisation: { $in: req.adminOrgIds } };
  await Project.updateMany(
    { ...scope, assignedUsers: userId, _id: { $nin: unique } },
    { $pull: { assignedUsers: userId, managers: userId } }
  );
  if (unique.length) {
    await Project.updateMany({ _id: { $in: unique } }, { $addToSet: { assignedUsers: userId } });
    const orgIds = [...new Set(found.map((p) => String(p.organisation)))];
    for (const organisation of orgIds) {
      await Membership.updateOne(
        { user: userId, organisation },
        { $setOnInsert: { user: userId, organisation, role: 'user', status: 'active', addedBy: req.user._id } },
        { upsert: true }
      );
    }
  }
  // Clear task assignments on projects (in these orgs) the user lost access to.
  const lost = (await Project.find({ ...scope, _id: { $nin: unique } }).select('_id').lean()).map((p) => p._id);
  await Task.updateMany({ assignee: userId, project: { $in: lost } }, { $set: { assignee: null } });
}

const listUsers = asyncHandler(async (req, res) => {
  const userIds = await Membership.distinct('user', { organisation: { $in: req.adminOrgIds } });
  const users = await User.find({ _id: { $in: userIds } }).sort({ name: 1 });
  const presented = await present(req, users);
  presented.sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name) : a.role === 'admin' ? -1 : 1));
  res.json({ users: presented });
});

const createUser = asyncHandler(async (req, res) => {
  const { name, email, password, projectIds } = req.body;

  if (await User.exists({ email })) {
    throw new ApiError(409, 'Someone already has an account with this email. Send them an invitation instead.');
  }
  let memberships = desiredMemberships(req, req.body) || [];
  if (!memberships.length && projectIds?.length) {
    const orgs = await Project.distinct('organisation', { _id: { $in: projectIds } });
    memberships = orgs.map((organisation) => ({ organisation: String(organisation), role: 'user' }));
  }
  if (!memberships.length) throw new ApiError(400, 'Choose at least one organisation');
  assertAdminOf(req, memberships.map((m) => m.organisation));

  const user = await User.create({
    name,
    email,
    role: 'user',
    organisations: [],
    passwordHash: await User.hashPassword(password),
  });
  try {
    await applyMemberships(req, user._id, memberships);
    if (projectIds) await syncProjectAccess(req, user._id, projectIds);
  } catch (err) {
    await Promise.all([User.deleteOne({ _id: user._id }), Membership.deleteMany({ user: user._id })]);
    throw err;
  }
  await syncUserLegacyFields(user._id);
  res.status(201).json({ user: await loadUser(req, user._id) });
});

const updateUser = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid user id');

  const user = await User.findById(id);
  const visible = user && (await Membership.exists({ user: id, organisation: { $in: req.adminOrgIds } }));
  if (!user || (!visible && !user._id.equals(req.user._id))) throw new ApiError(404, 'User not found');

  const [presented] = await present(req, [user]);
  const { name, email, password, projectIds } = req.body;

  const touchesAccount =
    (name !== undefined && name !== user.name) || (email !== undefined && email !== user.email) || Boolean(password);
  if (touchesAccount && !presented.manageable) {
    throw new ApiError(403, 'This person also belongs to other organisations, so only they can change their name, email or password');
  }
  if (email && email !== user.email && (await User.exists({ email }))) {
    throw new ApiError(409, 'A user with this email already exists');
  }

  const current = await Membership.find({ user: id, organisation: { $in: req.adminOrgIds } }).lean();
  const desired = desiredMemberships(req, req.body, current);
  if (desired) await applyMemberships(req, user._id, desired);
  if (projectIds) await syncProjectAccess(req, user._id, projectIds);

  if (name !== undefined) user.name = name;
  if (email !== undefined) user.email = email;
  if (password) user.passwordHash = await User.hashPassword(password);
  await user.save();
  await syncUserLegacyFields(user._id);

  res.json({ user: await loadUser(req, user._id) });
});

/**
 * Removes the person from every organisation the caller administers. If that leaves them with no
 * organisation at all, the account itself is deleted.
 */
const deleteUser = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid user id');
  if (req.user._id.equals(id)) throw new ApiError(400, 'You cannot delete your own account');

  const user = await User.findById(id);
  const mine = user ? await Membership.find({ user: id, organisation: { $in: req.adminOrgIds } }) : [];
  if (!user || !mine.length) throw new ApiError(404, 'User not found');

  for (const m of mine) {
    if (m.role === 'admin' && (await wouldLeaveNoAdmin(m.organisation, [id]))) {
      throw new ApiError(400, 'Every organisation needs at least one admin. Make someone else an admin first.');
    }
  }
  for (const m of mine) await removeFromOrganisation(user._id, m.organisation);

  const remaining = await Membership.countDocuments({ user: id });
  if (remaining === 0) {
    await User.deleteOne({ _id: id });
    await Promise.all([
      Project.updateMany({ assignedUsers: user._id }, { $pull: { assignedUsers: user._id, managers: user._id } }),
      Task.updateMany({ assignee: user._id }, { $set: { assignee: null } }),
      Meeting.updateMany({ attendees: user._id }, { $pull: { attendees: user._id } }),
      CalendarEvent.updateMany({ participants: user._id }, { $pull: { participants: user._id } }),
      Invitation.updateMany({ email: user.email, status: 'pending' }, { $set: { status: 'revoked', revokedAt: new Date() } }),
    ]);
    return res.json({ message: 'User deleted', id, deleted: true });
  }

  await syncUserLegacyFields(user._id);
  res.json({ message: 'Removed from your organisations', id, deleted: false });
});

module.exports = { listUsers, createUser, updateUser, deleteUser };
