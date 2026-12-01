const Membership = require('../models/Membership');
const User = require('../models/User');

/** Active memberships of a user as a Map of organisationId (string) → role ('admin' | 'user'). */
async function loadMembershipMap(userId) {
  const rows = await Membership.find({ user: userId, status: 'active' }).select('organisation role').lean();
  return new Map(rows.map((m) => [String(m.organisation), m.role]));
}

/** Ids (strings) of organisations where the map says the user is an admin. */
function adminOrgIds(map) {
  return [...map.entries()].filter(([, role]) => role === 'admin').map(([id]) => id);
}

/** Ids (strings) of the active org admins of an organisation. */
async function orgAdminIds(organisationId) {
  const rows = await Membership.find({ organisation: organisationId, role: 'admin', status: 'active' })
    .select('user')
    .lean();
  return rows.map((m) => String(m.user));
}

/** Ids (strings) of all active members of an organisation. */
async function orgMemberIds(organisationId) {
  const rows = await Membership.find({ organisation: organisationId, status: 'active' }).select('user').lean();
  return rows.map((m) => String(m.user));
}

/**
 * Keeps the legacy User.role / User.organisations fields in step with memberships, so older
 * clients and the JWT payload keep working. They are informational only: every permission
 * check reads Membership.
 */
async function syncUserLegacyFields(userIds) {
  const ids = [].concat(userIds).filter(Boolean);
  for (const id of ids) {
    const rows = await Membership.find({ user: id, status: 'active' }).select('organisation role').lean();
    await User.updateOne(
      { _id: id },
      {
        $set: {
          organisations: rows.map((m) => m.organisation),
          role: rows.some((m) => m.role === 'admin') ? 'admin' : 'user',
        },
      }
    );
  }
}

/**
 * Makes sure each user is an active member of the organisation. Existing memberships keep
 * their role (never downgraded or upgraded here); suspended ones are left suspended.
 */
async function ensureMemberships(userIds, organisationId, { role = 'user', addedBy = null } = {}) {
  const ids = [...new Set([].concat(userIds).map(String))];
  if (!ids.length) return;
  await Membership.bulkWrite(
    ids.map((user) => ({
      updateOne: {
        filter: { user, organisation: organisationId },
        update: { $setOnInsert: { user, organisation: organisationId, role, status: 'active', addedBy } },
        upsert: true,
      },
    }))
  );
  await syncUserLegacyFields(ids);
}

/** Throws-free check: would removing / downgrading these admins leave the organisation without one? */
async function wouldLeaveNoAdmin(organisationId, userIdsLosingAdmin) {
  const losing = new Set([].concat(userIdsLosingAdmin).map(String));
  const admins = await orgAdminIds(organisationId);
  return admins.length > 0 && admins.every((id) => losing.has(id));
}

module.exports = {
  loadMembershipMap,
  adminOrgIds,
  orgAdminIds,
  orgMemberIds,
  syncUserLegacyFields,
  ensureMemberships,
  wouldLeaveNoAdmin,
};
