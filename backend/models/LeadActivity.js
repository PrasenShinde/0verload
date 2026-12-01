const { Schema, model } = require('mongoose');

const ACTIVITY_TYPES = ['created', 'status', 'update', 'note', 'converted', 'imported'];

/** History of a lead: creation, status moves, field changes and free-text notes / follow-ups. */
const leadActivitySchema = new Schema(
  {
    lead: { type: Schema.Types.ObjectId, ref: 'Lead', required: true, index: true },
    organisation: { type: Schema.Types.ObjectId, ref: 'Organisation', required: true, index: true },
    type: { type: String, enum: ACTIVITY_TYPES, required: true },
    message: { type: String, default: '', maxlength: 5000 },
    field: { type: String, default: null },
    from: { type: Schema.Types.Mixed, default: null },
    to: { type: Schema.Types.Mixed, default: null },
    user: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

leadActivitySchema.set('toJSON', { versionKey: false });

module.exports = model('LeadActivity', leadActivitySchema);
module.exports.ACTIVITY_TYPES = ACTIVITY_TYPES;
