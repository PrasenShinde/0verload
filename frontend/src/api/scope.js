/**
 * A "scope" is where a module's records live: a project or an organisation workspace.
 * Its key is the API path prefix, e.g. "projects/<id>" or "organisations/<id>".
 * A bare id is treated as a project id, so older call sites keep working.
 */
export const scopePath = (scopeOrKey) => {
  const key = typeof scopeOrKey === 'string' ? scopeOrKey : scopeOrKey?.key;
  if (!key) return '';
  return key.includes('/') ? `/${key}` : `/projects/${key}`;
};

export const projectScope = (project) => ({
  kind: 'project',
  key: `projects/${project._id}`,
  id: project._id,
  members: project.assignedUsers || [],
});

export const organisationScope = (organisation, members = []) => ({
  kind: 'organisation',
  key: `organisations/${organisation._id}`,
  id: organisation._id,
  members,
});
