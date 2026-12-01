import { api } from './client';

export const projectsApi = {
  list: (organisation) =>
    api.get('/projects', { params: organisation ? { organisation } : {} }).then((r) => r.data.projects),
  get: (id) => api.get(`/projects/${id}`).then((r) => r.data.project),
  create: (data) => api.post('/projects', data).then((r) => r.data.project),
  update: (id, data) => api.patch(`/projects/${id}`, data).then((r) => r.data.project),
  remove: (id) => api.delete(`/projects/${id}`).then((r) => r.data),
  assign: (id, userIds, role = 'user') => api.post(`/projects/${id}/assign`, { userIds, role }).then((r) => r.data.project),
  setRole: (id, userId, role) => api.patch(`/projects/${id}/assign/${userId}`, { role }).then((r) => r.data.project),
  candidates: (id) => api.get(`/projects/${id}/candidates`).then((r) => r.data.users),
  unassign: (id, userId) => api.delete(`/projects/${id}/assign/${userId}`).then((r) => r.data.project),
};
