import { api } from './client';

export const invitationsApi = {
  list: (orgId) => api.get(`/organisations/${orgId}/invitations`).then((r) => r.data.invitations),
  create: (orgId, data) => api.post(`/organisations/${orgId}/invitations`, data).then((r) => r.data),
  resend: (orgId, id) => api.post(`/organisations/${orgId}/invitations/${id}/resend`).then((r) => r.data),
  revoke: (orgId, id) => api.delete(`/organisations/${orgId}/invitations/${id}`).then((r) => r.data),
  // Invitee side (public preview / register; accept needs a session).
  preview: (token) => api.get(`/invitations/${token}`, { skipAuthRedirect: true }).then((r) => r.data.invitation),
  accept: (token) => api.post(`/invitations/${token}/accept`).then((r) => r.data),
  register: (token, data) =>
    api.post(`/invitations/${token}/register`, data, { skipAuthRedirect: true }).then((r) => r.data),
};
