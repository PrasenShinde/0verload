const Notification = require('../models/Notification');
const realtime = require('./realtime');

/** Stores in-app notifications and pushes each one to its user's open sessions. Never throws. */
async function notify(items) {
  if (!items.length) return [];
  try {
    const created = await Notification.insertMany(items);
    const populated = await Notification.find({ _id: { $in: created.map((n) => n._id) } })
      .populate('actor', 'name email')
      .lean();
    populated.forEach((n) => realtime.emitToUser(String(n.user), 'notification:new', n));
    return populated;
  } catch (err) {
    console.error('[notify] Could not store notifications:', err.message);
    return [];
  }
}

module.exports = { notify };
