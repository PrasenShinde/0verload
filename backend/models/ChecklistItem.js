const { Schema, model } = require('mongoose');

/** One checklist item of one project (copied from a template at creation, then edited freely). */
const checklistItemSchema = new Schema(
  {
    project: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    order: { type: Number, default: 0 },
    done: { type: Boolean, default: false },
    completedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    completedAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

checklistItemSchema.set('toJSON', { versionKey: false });

module.exports = model('ChecklistItem', checklistItemSchema);
