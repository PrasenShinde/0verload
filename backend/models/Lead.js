const { Schema, model } = require('mongoose');

const LEAD_STATUSES = ['New', 'Contacted', 'Meeting Scheduled', 'Proposal Sent', 'Negotiation', 'Won', 'Lost'];
const LEAD_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];

const leadSchema = new Schema(
  {
    organisation: { type: Schema.Types.ObjectId, ref: 'Organisation', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    companyName: { type: String, default: '', trim: true, maxlength: 160 },
    contactPerson: { type: String, default: '', trim: true, maxlength: 120 },
    email: { type: String, default: '', trim: true, lowercase: true, maxlength: 200 },
    phone: { type: String, default: '', trim: true, maxlength: 40 },
    source: { type: String, default: '', trim: true, maxlength: 80 },
    interestedService: { type: String, default: '', trim: true, maxlength: 160 },
    owner: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    status: { type: String, enum: LEAD_STATUSES, default: 'New', index: true },
    priority: { type: String, enum: LEAD_PRIORITIES, default: 'Medium' },
    value: { type: Number, default: null, min: 0 },
    expectedCloseDate: { type: Date, default: null },
    nextFollowUp: { type: Date, default: null },
    description: { type: String, default: '', maxlength: 5000 },
    // Fractional position inside a pipeline column (Kanban).
    order: { type: Number, default: 0 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    // Lead → project conversion. `project` is the latest project created from this lead;
    // `conversions` keeps every one (a second conversion needs explicit confirmation).
    project: { type: Schema.Types.ObjectId, ref: 'Project', default: null, index: true },
    convertedAt: { type: Date, default: null },
    convertedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    conversions: [
      {
        _id: false,
        project: { type: Schema.Types.ObjectId, ref: 'Project' },
        at: { type: Date },
        by: { type: Schema.Types.ObjectId, ref: 'User' },
      },
    ],
  },
  { timestamps: true }
);

leadSchema.index({ organisation: 1, status: 1, order: 1 });
leadSchema.index({ organisation: 1, email: 1 });

leadSchema.set('toJSON', { versionKey: false });

module.exports = model('Lead', leadSchema);
module.exports.LEAD_STATUSES = LEAD_STATUSES;
module.exports.LEAD_PRIORITIES = LEAD_PRIORITIES;
