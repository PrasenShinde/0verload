const { Schema, model } = require('mongoose');

/**
 * A message in a project's group chat. Every query filters on `project`, so conversations never
 * mix between projects. `mentions` holds the ids of members tagged with @, validated on the server
 * against the project's members.
 */
const chatMessageSchema = new Schema(
  {
    project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    sender: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    body: { type: String, required: true, trim: true, maxlength: 4000 },
    mentions: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    // Client-generated id so a retried send is not stored twice.
    clientId: { type: String, default: null, maxlength: 64 },
  },
  { timestamps: true }
);

chatMessageSchema.index({ project: 1, createdAt: -1, _id: -1 });
chatMessageSchema.index({ project: 1, sender: 1, clientId: 1 }, { unique: true, partialFilterExpression: { clientId: { $type: 'string' } } });

chatMessageSchema.set('toJSON', { versionKey: false });

module.exports = model('ChatMessage', chatMessageSchema);
