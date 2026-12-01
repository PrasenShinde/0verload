const ChecklistItem = require('../models/ChecklistItem');
const ChecklistTemplate = require('../models/ChecklistTemplate');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { touchProject } = require('../utils/members');
const { findInScope } = require('../utils/scoped');

const populateItem = (query) => query.populate('completedBy', 'name email');

const listTemplates = asyncHandler(async (_req, res) => {
  const templates = await ChecklistTemplate.find({ active: true }).sort({ order: 1, name: 1 });
  res.json({ templates });
});

const listItems = asyncHandler(async (req, res) => {
  const items = await populateItem(ChecklistItem.find({ project: req.project._id })).sort({ order: 1, createdAt: 1 });
  res.json({ items });
});

// Adding, renaming, reordering and deleting items: project admins. Ticking items off: any member.
const createItem = asyncHandler(async (req, res) => {
  const last = await ChecklistItem.findOne({ project: req.project._id }).sort({ order: -1 });
  const item = await ChecklistItem.create({
    project: req.project._id,
    title: req.body.title,
    order: last ? last.order + 1 : 0,
    createdBy: req.user._id,
  });
  await touchProject(req.project._id);
  res.status(201).json({ item: await populateItem(ChecklistItem.findById(item._id)) });
});

const updateItem = asyncHandler(async (req, res) => {
  req.scope = { filter: { project: req.project._id } };
  const item = await findInScope(ChecklistItem, req, 'itemId', 'checklist item');
  const { title, order, done } = req.body;

  if ((title !== undefined || order !== undefined) && req.projectRole !== 'admin') {
    throw new ApiError(403, 'Only project admins can edit checklist items');
  }
  if (title !== undefined) item.title = title;
  if (order !== undefined) item.order = order;
  if (done !== undefined && done !== item.done) {
    item.done = done;
    item.completedBy = done ? req.user._id : null;
    item.completedAt = done ? new Date() : null;
  }
  await item.save();
  await touchProject(req.project._id);
  res.json({ item: await populateItem(ChecklistItem.findById(item._id)) });
});

const deleteItem = asyncHandler(async (req, res) => {
  req.scope = { filter: { project: req.project._id } };
  const item = await findInScope(ChecklistItem, req, 'itemId', 'checklist item');
  await item.deleteOne();
  await touchProject(req.project._id);
  res.json({ message: 'Checklist item deleted', id: item._id });
});

module.exports = { listTemplates, listItems, createItem, updateItem, deleteItem };
