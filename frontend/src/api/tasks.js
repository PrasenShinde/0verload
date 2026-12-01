import { api } from './client';
import { scopePath } from './scope';

// `scope` is a project id, a scope key ("organisations/<id>") or a scope object.
export const tasksApi = {
  list: (scope, params) => api.get(`${scopePath(scope)}/tasks`, { params }).then((r) => r.data.tasks),
  create: (scope, data) => api.post(`${scopePath(scope)}/tasks`, data).then((r) => r.data.task),
  update: (scope, taskId, data) => api.patch(`${scopePath(scope)}/tasks/${taskId}`, data).then((r) => r.data.task),
  remove: (scope, taskId) => api.delete(`${scopePath(scope)}/tasks/${taskId}`).then((r) => r.data),
};
