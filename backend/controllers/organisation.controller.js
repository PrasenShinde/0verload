const Organisation = require('../models/Organisation');
const Membership = require('../models/Membership');
const asyncHandler = require('../utils/asyncHandler');

const withRole = (req, org) => ({ ...org.toJSON(), myRole: req.orgRole(org._id) });

/** Only organisations the caller is an active member of, each with the caller's role there. */
const listOrganisations = asyncHandler(async (req, res) => {
  const ids = [...req.memberships.keys()];
  const organisations = await Organisation.find({ _id: { $in: ids } }).sort({ order: 1, name: 1 });
  res.json({ organisations: organisations.map((o) => withRole(req, o)) });
});

const getOrganisation = asyncHandler(async (req, res) => {
  res.json({ organisation: withRole(req, req.organisation) });
});

/** Active members with their organisation role (org admins only — used for owner / assignee pickers). */
const listMembers = asyncHandler(async (req, res) => {
  const rows = await Membership.find({ organisation: req.organisation._id, status: 'active' })
    .populate('user', 'name email')
    .lean();
  const members = rows
    .filter((m) => m.user)
    .map((m) => ({ ...m.user, orgRole: m.role }))
    .sort((a, b) => (a.orgRole === b.orgRole ? a.name.localeCompare(b.name) : a.orgRole === 'admin' ? -1 : 1));
  res.json({ members });
});

module.exports = { listOrganisations, getOrganisation, listMembers };
