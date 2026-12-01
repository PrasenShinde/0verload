const { Schema, model } = require('mongoose');

const ORG_ROLES = ['admin', 'user'];
const MEMBERSHIP_STATUSES = ['active', 'suspended'];

/**
 * A user's role inside one organisation. Roles are per organisation: the same account can be an
 * admin in one organisation and a regular user in another. Admin rights never carry over.
 */
const membershipSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    organisation: { type: Schema.Types.ObjectId, ref: 'Organisation', required: true, index: true },
    role: { type: String, enum: ORG_ROLES, default: 'user' },
    status: { type: String, enum: MEMBERSHIP_STATUSES, default: 'active' },
    addedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

membershipSchema.index({ user: 1, organisation: 1 }, { unique: true });

membershipSchema.set('toJSON', { versionKey: false });

module.exports = model('Membership', membershipSchema);
module.exports.ORG_ROLES = ORG_ROLES;
module.exports.MEMBERSHIP_STATUSES = MEMBERSHIP_STATUSES;
