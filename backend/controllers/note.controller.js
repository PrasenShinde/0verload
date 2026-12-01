const Note = require('../models/Note');
const asyncHandler = require('../utils/asyncHandler');
const { findInScope } = require('../utils/scoped');

// Notes for a project (/projects/:id/notes) or an organisation workspace (/organisations/:orgId/notes).

const populateNote = (query) => query.populate('createdBy', 'name email').populate('updatedBy', 'name email');

const listNotes = asyncHandler(async (req, res) => {
  const notes = await populateNote(Note.find(req.scope.filter)).sort({ pinned: -1, updatedAt: -1 });
  res.json({ notes });
});

const createNote = asyncHandler(async (req, res) => {
  const note = await Note.create({
    ...req.body,
    ...req.scope.assign,
    createdBy: req.user._id,
    updatedBy: req.user._id,
  });
  await req.scope.touch();
  res.status(201).json({ note: await populateNote(Note.findById(note._id)) });
});

const updateNote = asyncHandler(async (req, res) => {
  const note = await findInScope(Note, req, 'noteId', 'note');
  Object.assign(note, req.body, { updatedBy: req.user._id });
  await note.save();
  await req.scope.touch();
  res.json({ note: await populateNote(Note.findById(note._id)) });
});

const deleteNote = asyncHandler(async (req, res) => {
  const note = await findInScope(Note, req, 'noteId', 'note');
  await note.deleteOne();
  await req.scope.touch();
  res.json({ message: 'Note deleted', id: note._id });
});

module.exports = { listNotes, createNote, updateNote, deleteNote };
