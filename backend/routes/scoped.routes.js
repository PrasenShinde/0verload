const { Router } = require('express');
const validate = require('../middleware/validate');
const schemas = require('../utils/schemas');
const tasks = require('../controllers/task.controller');
const meetings = require('../controllers/meeting.controller');
const notes = require('../controllers/note.controller');
const events = require('../controllers/event.controller');

/**
 * Todo, meetings, notes and calendar events — the four modules that exist both in projects and in
 * organisation workspaces. Mounted after a middleware that sets req.scope (requireProjectAccess or
 * requireOrgScope), so the same handlers serve both levels without mixing their data.
 */
function scopedModules(guard) {
  const router = Router({ mergeParams: true });
  router.use(guard);

  router.get('/tasks', tasks.listTasks);
  router.post('/tasks', validate({ body: schemas.taskCreate }), tasks.createTask);
  router.patch('/tasks/:taskId', validate({ body: schemas.taskUpdate }), tasks.updateTask);
  router.delete('/tasks/:taskId', tasks.deleteTask);

  router.get('/meetings', meetings.listMeetings);
  router.post('/meetings', validate({ body: schemas.meetingCreate }), meetings.createMeeting);
  router.patch('/meetings/:meetingId', validate({ body: schemas.meetingUpdate }), meetings.updateMeeting);
  router.delete('/meetings/:meetingId', meetings.deleteMeeting);

  router.get('/notes', notes.listNotes);
  router.post('/notes', validate({ body: schemas.noteCreate }), notes.createNote);
  router.patch('/notes/:noteId', validate({ body: schemas.noteUpdate }), notes.updateNote);
  router.delete('/notes/:noteId', notes.deleteNote);

  router.get('/events', events.listEvents);
  router.post('/events', validate({ body: schemas.eventCreate }), events.createEvent);
  router.patch('/events/:eventId', validate({ body: schemas.eventUpdate }), events.updateEvent);
  router.delete('/events/:eventId', events.deleteEvent);

  return router;
}

module.exports = scopedModules;
