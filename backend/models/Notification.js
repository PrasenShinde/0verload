const { Schema, model } = require('mongoose');

const NOTIFICATION_TYPES = ['chat_mention', 'chat_message'];

/** In-app notification for one user. Read by GET /api/notifications (only the owner's). */
const notificationSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    actor: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    project: { type: Schema.Types.ObjectId, ref: 'Project', default: null },
    organisation: { type: Schema.Types.ObjectId, ref: 'Organisation', default: null },
    message: { type: Schema.Types.ObjectId, ref: 'ChatMessage', default: null },
    title: { type: String, required: true, maxlength: 200 },
    body: { type: String, default: '', maxlength: 300 },
    link: { type: String, default: '', maxlength: 300 },
    readAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.index({ user: 1, readAt: 1 });
// Old notifications are cleaned up automatically after 90 days.
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

notificationSchema.set('toJSON', { versionKey: false });

module.exports = model('Notification', notificationSchema);
module.exports.NOTIFICATION_TYPES = NOTIFICATION_TYPES;
