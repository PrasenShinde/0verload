const { Schema, model } = require('mongoose');
const { applyScope } = require('./scope');

const noteSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    content: { type: String, default: '', maxlength: 20000 },
    pinned: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

applyScope(noteSchema);

noteSchema.set('toJSON', { versionKey: false });

module.exports = model('Note', noteSchema);
