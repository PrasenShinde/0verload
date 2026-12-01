const Task = require('../models/Task');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { isScopeMember } = require('../utils/members');
const { findInScope } = require('../utils/scoped');

// Works for project-level tasks (/projects/:id/tasks) and organisation todos (/organisations/:orgId/tasks):
// req.scope (set by requireProjectAccess / requireOrgScope) decides which.

const populateTask = (query) => query.populate('assignee', 'name email role').populate('createdBy', 'name email');

async function assertAssignee(scope, assignee) {
  if (assignee && !(await isScopeMember(scope, assignee))) {
    throw new ApiError(
      400,
      scope.kind === 'project'
        ? 'The assignee must be a user with access to this project'
        : 'The assignee must be an admin of this organisation'
    );
  }
}

const listTasks = asyncHandler(async (req, res) => {
  const filter = { ...req.scope.filter };
  // ?mine=assigned | created — "assigned to me" / "created by me" views.
  if (req.query.mine === 'assigned') filter.assignee = req.user._id;
  if (req.query.mine === 'created') filter.createdBy = req.user._id;
  const tasks = await populateTask(Task.find(filter)).sort({ order: 1, createdAt: 1 });
  res.json({ tasks });
});

const createTask = asyncHandler(async (req, res) => {
  const data = req.body;
  await assertAssignee(req.scope, data.assignee);

  if (data.order === undefined) {
    // Append to the bottom of the target column.
    const last = await Task.findOne({ ...req.scope.filter, status: data.status }).sort({ order: -1 });
    data.order = last ? last.order + 1 : 0;
  }

  const task = await Task.create({ ...data, ...req.scope.assign, createdBy: req.user._id });
  await req.scope.touch();
  res.status(201).json({ task: await populateTask(Task.findById(task._id)) });
});

const updateTask = asyncHandler(async (req, res) => {
  const task = await findInScope(Task, req, 'taskId', 'task');
  const data = req.body;
  if (data.assignee !== undefined) await assertAssignee(req.scope, data.assignee);

  Object.assign(task, data);
  await task.save();
  await req.scope.touch();
  res.json({ task: await populateTask(Task.findById(task._id)) });
});

const deleteTask = asyncHandler(async (req, res) => {
  const task = await findInScope(Task, req, 'taskId', 'task');
  await task.deleteOne();
  await req.scope.touch();
  res.json({ message: 'Task deleted', id: task._id });
});

module.exports = { listTasks, createTask, updateTask, deleteTask };
