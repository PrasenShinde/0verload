const { Schema, model } = require('mongoose');

/** When a user last read a project's chat (drives unread counts without a notification per message). */
const chatReadStateSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    lastReadAt: { type: Date, required: true },
  },
  { timestamps: false }
);

chatReadStateSchema.index({ user: 1, project: 1 }, { unique: true });

module.exports = model('ChatReadState', chatReadStateSchema);
