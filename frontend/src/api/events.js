import { api } from './client';
import { scopePath } from './scope';

export const eventsApi = {
  list: (scope) => api.get(`${scopePath(scope)}/events`).then((r) => r.data.events),
  create: (scope, data) => api.post(`${scopePath(scope)}/events`, data).then((r) => r.data.event),
  update: (scope, eventId, data) => api.patch(`${scopePath(scope)}/events/${eventId}`, data).then((r) => r.data.event),
  remove: (scope, eventId) => api.delete(`${scopePath(scope)}/events/${eventId}`).then((r) => r.data),
};
