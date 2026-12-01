import { api } from './client';

export const checklistApi = {
  templates: () => api.get('/checklist-templates').then((r) => r.data.templates),
  list: (projectId) => api.get(`/projects/${projectId}/checklist`).then((r) => r.data.items),
  create: (projectId, data) => api.post(`/projects/${projectId}/checklist`, data).then((r) => r.data.item),
  update: (projectId, itemId, data) => api.patch(`/projects/${projectId}/checklist/${itemId}`, data).then((r) => r.data.item),
  remove: (projectId, itemId) => api.delete(`/projects/${projectId}/checklist/${itemId}`).then((r) => r.data),
};
