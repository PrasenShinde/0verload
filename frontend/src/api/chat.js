import { api } from './client';

export const chatApi = {
  /** Newest page first from the server, returned oldest → newest. `before` = message id cursor. */
  messages: (projectId, { before, limit } = {}) =>
    api.get(`/projects/${projectId}/chat/messages`, { params: { before, limit } }).then((r) => r.data),
  send: (projectId, data) => api.post(`/projects/${projectId}/chat/messages`, data).then((r) => r.data.message),
  members: (projectId) => api.get(`/projects/${projectId}/chat/members`).then((r) => r.data.members),
  markRead: (projectId) => api.post(`/projects/${projectId}/chat/read`, {}, { skipSlowTracking: true }).then((r) => r.data),
};

export const notificationsApi = {
  list: () => api.get('/notifications', { skipSlowTracking: true }).then((r) => r.data),
  markRead: (id) => api.patch(`/notifications/${id}/read`).then((r) => r.data),
  markAllRead: (projectId) => api.post('/notifications/read-all', projectId ? { projectId } : {}).then((r) => r.data),
  preferences: () => api.get('/notifications/preferences').then((r) => r.data.preferences),
  updatePreferences: (data) => api.patch('/notifications/preferences', data).then((r) => r.data.preferences),
  chatUnread: () => api.get('/notifications/chat-unread', { skipSlowTracking: true }).then((r) => r.data.unread),
};
