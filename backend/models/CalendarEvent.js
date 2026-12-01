const { Schema, model } = require('mongoose');
const { applyScope } = require('./scope');

const calendarEventSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: '', maxlength: 5000 },
    start: { type: Date, required: true },
    end: { type: Date, required: true },
    allDay: { type: Boolean, default: false },
    participants: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

applyScope(calendarEventSchema);
calendarEventSchema.index({ start: 1 });

calendarEventSchema.set('toJSON', { versionKey: false });

module.exports = model('CalendarEvent', calendarEventSchema);
