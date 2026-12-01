import { api } from './client';
import { scopePath } from './scope';

export const notesApi = {
  list: (scope) => api.get(`${scopePath(scope)}/notes`).then((r) => r.data.notes),
  create: (scope, data) => api.post(`${scopePath(scope)}/notes`, data).then((r) => r.data.note),
  update: (scope, noteId, data) => api.patch(`${scopePath(scope)}/notes/${noteId}`, data).then((r) => r.data.note),
  remove: (scope, noteId) => api.delete(`${scopePath(scope)}/notes/${noteId}`).then((r) => r.data),
};
