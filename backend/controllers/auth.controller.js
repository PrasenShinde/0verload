const User = require('../models/User');
const Membership = require('../models/Membership');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { signToken } = require('../utils/token');

const ORG_FIELDS = 'name slug order theme';

/** The user plus their active per-organisation roles (what the UI uses to decide what to show). */
async function withMemberships(user) {
  const rows = await Membership.find({ user: user._id, status: 'active' }).populate('organisation', ORG_FIELDS).lean();
  const memberships = rows
    .filter((m) => m.organisation)
    .map((m) => ({ organisation: m.organisation, role: m.role }))
    .sort((a, b) => (a.organisation.order ?? 0) - (b.organisation.order ?? 0));
  const json = user.toJSON();
  json.memberships = memberships;
  json.organisations = memberships.map((m) => m.organisation);
  json.role = memberships.some((m) => m.role === 'admin') ? 'admin' : 'user';
  return json;
}

const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email }).select('+passwordHash');
  // Same message for unknown email and wrong password, so accounts can't be enumerated.
  if (!user || !(await user.comparePassword(password))) {
    throw new ApiError(401, 'Incorrect email or password');
  }

  res.json({ token: signToken(user), user: await withMemberships(user) });
});

const me = asyncHandler(async (req, res) => {
  res.json({ user: await withMemberships(req.user) });
});

module.exports = { login, me, withMemberships };
