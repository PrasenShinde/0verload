const { Schema, model } = require('mongoose');
const { applyScope } = require('./scope');

const meetingSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: '', maxlength: 5000 },
    startTime: { type: Date, required: true },
    endTime: { type: Date, required: true },
    link: { type: String, default: '', trim: true },
    attendees: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

applyScope(meetingSchema);

meetingSchema.set('toJSON', { versionKey: false });

module.exports = model('Meeting', meetingSchema);
