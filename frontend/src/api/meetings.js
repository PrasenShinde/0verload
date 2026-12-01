import { api } from './client';
import { scopePath } from './scope';

export const meetingsApi = {
  list: (scope) => api.get(`${scopePath(scope)}/meetings`).then((r) => r.data.meetings),
  create: (scope, data) => api.post(`${scopePath(scope)}/meetings`, data).then((r) => r.data.meeting),
  update: (scope, meetingId, data) =>
    api.patch(`${scopePath(scope)}/meetings/${meetingId}`, data).then((r) => r.data.meeting),
  remove: (scope, meetingId) => api.delete(`${scopePath(scope)}/meetings/${meetingId}`).then((r) => r.data),
};
