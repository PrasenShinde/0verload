const { Schema, model } = require('mongoose');
const { applyScope } = require('./scope');

const TASK_STATUSES = ['To Do', 'In Progress', 'Pending', 'Completed'];
const TASK_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];

const subtaskSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    done: { type: Boolean, default: false },
  },
  { _id: true }
);

const taskSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: '', maxlength: 5000 },
    status: { type: String, enum: TASK_STATUSES, default: 'To Do' },
    priority: { type: String, enum: TASK_PRIORITIES, default: 'Medium' },
    assignee: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    dueDate: { type: Date, default: null },
    subtasks: { type: [subtaskSchema], default: [] },
    completedAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    // Fractional position inside a Kanban column so a drop needs a single PATCH.
    order: { type: Number, default: 0 },
  },
  { timestamps: true }
);

// project-level (`project`) or organisation-level (`organisation`) todo
applyScope(taskSchema);

taskSchema.pre('save', function trackCompletion(next) {
  if (this.isModified('status')) this.completedAt = this.status === 'Completed' ? new Date() : null;
  next();
});

taskSchema.set('toJSON', { versionKey: false });

module.exports = model('Task', taskSchema);
module.exports.TASK_STATUSES = TASK_STATUSES;
module.exports.TASK_PRIORITIES = TASK_PRIORITIES;
