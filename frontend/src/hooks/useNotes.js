import { notesApi } from '@/api/notes';
import { makeScopedHooks } from './crud';

const notes = makeScopedHooks('notes', notesApi, {
  create: { success: 'Note created', error: 'Could not create the note' },
  update: { success: 'Note saved', error: 'Could not save the note' },
  remove: { success: 'Note deleted', error: 'Could not delete the note' },
});

export const useNotes = notes.useList;
export const useCreateNote = notes.useCreate;
export const useUpdateNote = notes.useUpdate;
export const useDeleteNote = notes.useDelete;
