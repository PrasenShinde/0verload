import { api } from './client';
import { scopePath } from './scope';

/**
 * Files for a scope: a project ("projects/<id>", or a bare project id for older call sites) or an
 * organisation workspace ("organisations/<id>"). The API keeps the two sets separate.
 */
export const filesApi = {
  list: (scope, params) => api.get(`${scopePath(scope)}/files`, { params }).then((r) => r.data.files),
  upload: (scope, files, onProgress) => {
    const form = new FormData();
    files.forEach((file) => form.append('files', file));
    return api
      .post(`${scopePath(scope)}/files`, form, {
        skipSlowTracking: true,
        timeout: 5 * 60_000,
        onUploadProgress: (e) => onProgress?.(e.total ? Math.round((e.loaded / e.total) * 100) : 0),
      })
      .then((r) => r.data.files);
  },
  /** Fetches the bytes through the access-checked API endpoint. */
  blob: (scope, fileId, { inline = false } = {}) =>
    api
      .get(`${scopePath(scope)}/files/${fileId}/download`, {
        params: inline ? { inline: 1 } : undefined,
        responseType: 'blob',
        skipSlowTracking: true,
        timeout: 5 * 60_000,
      })
      .then((r) => r.data),
  remove: (scope, fileId) => api.delete(`${scopePath(scope)}/files/${fileId}`).then((r) => r.data),
};
