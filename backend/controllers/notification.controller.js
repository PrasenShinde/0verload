const mongoose = require('mongoose');
const Notification = require('../models/Notification');
const ChatMessage = require('../models/ChatMessage');
const ChatReadState = require('../models/ChatReadState');
const Project = require('../models/Project');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

// Every query is filtered by req.user._id: people only ever see their own notifications.

const listNotifications = asyncHandler(async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 100);
  const [notifications, unread] = await Promise.all([
    Notification.find({ user: req.user._id })
      .populate('actor', 'name email')
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean(),
    Notification.countDocuments({ user: req.user._id, readAt: null }),
  ]);
  res.json({ notifications, unread });
});

const markNotificationRead = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid notification id');
  const n = await Notification.findOneAndUpdate(
    { _id: req.params.id, user: req.user._id },
    { $set: { readAt: new Date() } },
    { new: true }
  );
  if (!n) throw new ApiError(404, 'Notification not found');
  res.json({ notification: n });
});

const markAllRead = asyncHandler(async (req, res) => {
  const filter = { user: req.user._id, readAt: null };
  if (req.body?.projectId && mongoose.isValidObjectId(req.body.projectId)) filter.project = req.body.projectId;
  const { modifiedCount } = await Notification.updateMany(filter, { $set: { readAt: new Date() } });
  res.json({ updated: modifiedCount });
});

const getPreferences = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select('notificationPrefs').lean();
  res.json({ preferences: { chatMentions: true, chatMessages: false, ...(user?.notificationPrefs || {}) } });
});

const updatePreferences = asyncHandler(async (req, res) => {
  const set = {};
  for (const key of ['chatMentions', 'chatMessages']) {
    if (typeof req.body[key] === 'boolean') set[`notificationPrefs.${key}`] = req.body[key];
  }
  const user = await User.findByIdAndUpdate(req.user._id, { $set: set }, { new: true }).select('notificationPrefs').lean();
  res.json({ preferences: user.notificationPrefs });
});

/** Unread chat messages per project, for projects the caller can open. */
const chatUnread = asyncHandler(async (req, res) => {
  const activeOrgs = [...req.memberships.keys()];
  const projects = await Project.find({
    $or: [
      { organisation: { $in: req.adminOrgIds } },
      { assignedUsers: req.user._id, organisation: { $in: activeOrgs } },
    ],
  })
    .select('_id')
    .lean();
  const ids = projects.map((p) => p._id);
  const states = await ChatReadState.find({ user: req.user._id, project: { $in: ids } }).lean();
  const readAt = new Map(states.map((s) => [String(s.project), s.lastReadAt]));
  const counts = {};
  await Promise.all(
    ids.map(async (id) => {
      const since = readAt.get(String(id)) || new Date(0);
      const n = await ChatMessage.countDocuments({ project: id, sender: { $ne: req.user._id }, createdAt: { $gt: since } }).limit(100);
      if (n) counts[String(id)] = n;
    })
  );
  res.json({ unread: counts });
});

module.exports = { listNotifications, markNotificationRead, markAllRead, getPreferences, updatePreferences, chatUnread };
