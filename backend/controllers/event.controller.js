const CalendarEvent = require('../models/CalendarEvent');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { filterScopeMembers } = require('../utils/members');
const { findInScope } = require('../utils/scoped');

// Calendar events for a project or an organisation workspace (see req.scope).

const populateEvent = (query) =>
  query.populate('participants', 'name email role').populate('createdBy', 'name email');

async function assertParticipants(scope, participants) {
  const valid = await filterScopeMembers(scope, participants);
  if (valid.length !== new Set(participants.map(String)).size) {
    throw new ApiError(
      400,
      scope.kind === 'project'
        ? 'Participants must be users with access to this project'
        : 'Participants must be admins of this organisation'
    );
  }
  return valid;
}

const listEvents = asyncHandler(async (req, res) => {
  const filter = { ...req.scope.filter };
  // Optional window: ?from=ISO&to=ISO returns events overlapping it.
  const from = req.query.from ? new Date(req.query.from) : null;
  const to = req.query.to ? new Date(req.query.to) : null;
  if (from && !Number.isNaN(from.getTime())) filter.end = { $gte: from };
  if (to && !Number.isNaN(to.getTime())) filter.start = { $lte: to };
  const events = await populateEvent(CalendarEvent.find(filter)).sort({ start: 1 });
  res.json({ events });
});

const createEvent = asyncHandler(async (req, res) => {
  const data = req.body;
  data.participants = await assertParticipants(req.scope, data.participants);
  const event = await CalendarEvent.create({
    ...data,
    ...req.scope.assign,
    createdBy: req.user._id,
    updatedBy: req.user._id,
  });
  await req.scope.touch();
  res.status(201).json({ event: await populateEvent(CalendarEvent.findById(event._id)) });
});

const updateEvent = asyncHandler(async (req, res) => {
  const event = await findInScope(CalendarEvent, req, 'eventId', 'event');
  const data = req.body;
  if (data.participants) data.participants = await assertParticipants(req.scope, data.participants);

  const start = data.start ?? event.start;
  const end = data.end ?? event.end;
  if (end < start) throw new ApiError(400, 'The end must not be before the start');

  Object.assign(event, data, { updatedBy: req.user._id });
  await event.save();
  await req.scope.touch();
  res.json({ event: await populateEvent(CalendarEvent.findById(event._id)) });
});

const deleteEvent = asyncHandler(async (req, res) => {
  const event = await findInScope(CalendarEvent, req, 'eventId', 'event');
  await event.deleteOne();
  await req.scope.touch();
  res.json({ message: 'Event deleted', id: event._id });
});

module.exports = { listEvents, createEvent, updateEvent, deleteEvent };
