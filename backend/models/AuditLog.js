const { Schema, model } = require('mongoose');

/**
 * Append-only record of security-relevant actions (invitations, bulk deletes, imports, conversions).
 * Never contains secrets or raw tokens.
 */
const auditLogSchema = new Schema(
  {
    action: { type: String, required: true, maxlength: 80 },
    actor: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    organisation: { type: Schema.Types.ObjectId, ref: 'Organisation', default: null, index: true },
    targetType: { type: String, default: null, maxlength: 40 },
    targetId: { type: Schema.Types.ObjectId, default: null },
    meta: { type: Schema.Types.Mixed, default: {} },
    ip: { type: String, default: null, maxlength: 64 },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

auditLogSchema.index({ organisation: 1, createdAt: -1 });
auditLogSchema.index({ action: 1, createdAt: -1 });

module.exports = model('AuditLog', auditLogSchema);
