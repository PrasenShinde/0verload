const mongoose = require('mongoose');
const ChatMessage = require('../models/ChatMessage');
const ChatReadState = require('../models/ChatReadState');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { filterScopeMembers } = require('../utils/members');
const { notify } = require('../utils/notify');
const realtime = require('../utils/realtime');

// Project group chat. Mounted behind requireProjectAccess, so req.project is a project the caller
// can open, and every query below is filtered by req.project._id (no cross-project reads or writes).

const PAGE_SIZE = 30;
const populateMessage = (query) => query.populate('sender', 'name email').populate('mentions', 'name email');

const listMessages = asyncHandler(async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || PAGE_SIZE, 1), 100);
  const filter = { project: req.project._id };
  if (req.query.before) {
    if (!mongoose.isValidObjectId(req.query.before)) throw new ApiError(400, 'Invalid cursor');
    filter._id = { $lt: req.query.before };
  }
  const rows = await populateMessage(ChatMessage.find(filter)).sort({ _id: -1 }).limit(limit + 1);
  const hasMore = rows.length > limit;
  res.json({ messages: rows.slice(0, limit).reverse(), hasMore });
});

/** People who can read the chat and can be @mentioned: project members plus the organisation's admins. */
const listChatMembers = asyncHandler(async (req, res) => {
  const ids = await req.scope.memberIds();
  const users = await User.find({ _id: { $in: ids } }).select('name email').sort({ name: 1 }).lean();
  res.json({ members: users });
});

const sendMessage = asyncHandler(async (req, res) => {
  const { body, mentions = [], clientId } = req.body;
  const project = req.project;

  // A retried send (same clientId) returns the stored message instead of a duplicate.
  if (clientId) {
    const existing = await populateMessage(ChatMessage.findOne({ project: project._id, sender: req.user._id, clientId }));
    if (existing) return res.status(200).json({ message: existing });
  }

  // Mentions are only kept for people who can actually read this chat; never for yourself.
  const allowedMentions = (await filterScopeMembers(req.scope, mentions)).filter((id) => id !== String(req.user._id));

  let message;
  try {
    message = await ChatMessage.create({
      project: project._id,
      sender: req.user._id,
      body,
      mentions: allowedMentions,
      clientId: clientId || null,
    });
  } catch (err) {
    if (err.code === 11000 && clientId) {
      const existing = await populateMessage(ChatMessage.findOne({ project: project._id, sender: req.user._id, clientId }));
      return res.status(200).json({ message: existing });
    }
    throw err;
  }
  const populated = await populateMessage(ChatMessage.findById(message._id));
  await ChatReadState.updateOne(
    { user: req.user._id, project: project._id },
    { $set: { lastReadAt: message.createdAt } },
    { upsert: true }
  );

  await realtime.emitToProject(String(project._id), 'chat:message', { projectId: String(project._id), message: populated.toJSON() });

  // Notifications: @mentions (unless turned off) and, for people who opted in, every new message.
  const preview = body.length > 140 ? `${body.slice(0, 137)}…` : body;
  const link = `/projects/${project._id}?tab=chat`;
  const memberIds = (await req.scope.memberIds()).filter((id) => id !== String(req.user._id));
  const prefs = await User.find({ _id: { $in: memberIds } }).select('notificationPrefs').lean();
  const prefOf = new Map(prefs.map((u) => [String(u._id), u.notificationPrefs || {}]));
  const mentioned = new Set(allowedMentions);
  const targets = [];
  for (const id of memberIds) {
    const p = prefOf.get(id) || {};
    if (mentioned.has(id) && p.chatMentions !== false) {
      targets.push({ user: id, type: 'chat_mention', title: `${req.user.name} mentioned you in ${project.name}` });
    } else if (!mentioned.has(id) && p.chatMessages === true) {
      targets.push({ user: id, type: 'chat_message', title: `New message from ${req.user.name} in ${project.name}` });
    }
  }
  await notify(
    targets.map((t) => ({
      ...t,
      actor: req.user._id,
      project: project._id,
      organisation: project.organisation,
      message: message._id,
      body: preview,
      link,
    }))
  );

  res.status(201).json({ message: populated });
});

/** Marks the chat as read up to now (or up to a given time). */
const markRead = asyncHandler(async (req, res) => {
  const at = req.body?.at ? new Date(req.body.at) : new Date();
  const lastReadAt = Number.isNaN(at.getTime()) || at > new Date() ? new Date() : at;
  await ChatReadState.updateOne(
    { user: req.user._id, project: req.project._id },
    { $max: { lastReadAt } },
    { upsert: true }
  );
  res.json({ ok: true });
});

module.exports = { listMessages, listChatMembers, sendMessage, markRead, PAGE_SIZE };
