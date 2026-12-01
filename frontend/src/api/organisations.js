import { api } from './client';

export const organisationsApi = {
  /** Only organisations the user belongs to, each with `myRole`. */
  list: () => api.get('/organisations').then((r) => r.data.organisations),
  members: (orgId) => api.get(`/organisations/${orgId}/members`).then((r) => r.data.members),
};
