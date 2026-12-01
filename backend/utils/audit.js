const AuditLog = require('../models/AuditLog');

/** Records an audit event. Never throws: an audit write failure must not break the request. */
async function audit(req, action, { organisation = null, targetType = null, targetId = null, meta = {} } = {}) {
  try {
    await AuditLog.create({
      action,
      actor: req?.user?._id || null,
      organisation,
      targetType,
      targetId,
      meta,
      ip: req?.ip || null,
    });
  } catch (err) {
    console.error(`[audit] Could not record ${action}:`, err.message);
  }
}

module.exports = { audit };
