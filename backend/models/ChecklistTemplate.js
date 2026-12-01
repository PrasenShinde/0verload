const { Schema, model } = require('mongoose');

/**
 * Reusable checklist for a project type. New project types are added as new templates
 * (see utils/checklistTemplates.js for the seeded ones); nothing in the code branches on the key.
 */
const checklistTemplateSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 60 },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, default: '', maxlength: 500 },
    items: [{ type: String, trim: true, maxlength: 200 }],
    order: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

checklistTemplateSchema.set('toJSON', { versionKey: false });

module.exports = model('ChecklistTemplate', checklistTemplateSchema);
