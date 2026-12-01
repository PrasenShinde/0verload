const Meeting = require('../models/Meeting');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { filterScopeMembers } = require('../utils/members');
const { findInScope } = require('../utils/scoped');

// Shared by project meetings and organisation meetings (see req.scope).

const populateMeeting = (query) =>
  query.populate('attendees', 'name email role').populate('createdBy', 'name email');

async function assertAttendees(scope, attendees) {
  const valid = await filterScopeMembers(scope, attendees);
  if (valid.length !== new Set(attendees.map(String)).size) {
    throw new ApiError(
      400,
      scope.kind === 'project'
        ? 'Attendees must be users with access to this project'
        : 'Attendees must be admins of this organisation'
    );
  }
  return valid;
}

const listMeetings = asyncHandler(async (req, res) => {
  const meetings = await populateMeeting(Meeting.find(req.scope.filter)).sort({ startTime: 1 });
  res.json({ meetings });
});

const createMeeting = asyncHandler(async (req, res) => {
  const data = req.body;
  data.attendees = await assertAttendees(req.scope, data.attendees);

  const meeting = await Meeting.create({ ...data, ...req.scope.assign, createdBy: req.user._id });
  await req.scope.touch();
  res.status(201).json({ meeting: await populateMeeting(Meeting.findById(meeting._id)) });
});

const updateMeeting = asyncHandler(async (req, res) => {
  const meeting = await findInScope(Meeting, req, 'meetingId', 'meeting');
  const data = req.body;
  if (data.attendees) data.attendees = await assertAttendees(req.scope, data.attendees);

  const startTime = data.startTime ?? meeting.startTime;
  const endTime = data.endTime ?? meeting.endTime;
  if (endTime <= startTime) throw new ApiError(400, 'End time must be after start time');

  Object.assign(meeting, data);
  await meeting.save();
  await req.scope.touch();
  res.json({ meeting: await populateMeeting(Meeting.findById(meeting._id)) });
});

const deleteMeeting = asyncHandler(async (req, res) => {
  const meeting = await findInScope(Meeting, req, 'meetingId', 'meeting');
  await meeting.deleteOne();
  await req.scope.touch();
  res.json({ message: 'Meeting deleted', id: meeting._id });
});

module.exports = { listMeetings, createMeeting, updateMeeting, deleteMeeting };
