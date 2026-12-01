/** Normalises a project id / scope key / scope object to the scope key used in query keys. */
export const scopeKeyOf = (scope) => {
  const key = typeof scope === 'string' ? scope : scope?.key;
  if (!key) return null;
  return key.includes('/') ? key : `projects/${key}`;
};

/** Project id for a project scope key ("projects/<id>"), else null. */
export const projectIdOf = (scope) => {
  const key = scopeKeyOf(scope);
  return key?.startsWith('projects/') ? key.slice('projects/'.length) : null;
};

/** Invalidates a scope's list plus the project summary (counts) when it's a project scope. */
export function refreshScope(qc, resource, scope) {
  const key = scopeKeyOf(scope);
  qc.invalidateQueries({ queryKey: [resource, key] });
  const projectId = projectIdOf(scope);
  if (projectId) {
    qc.invalidateQueries({ queryKey: ['project', projectId] });
    if (resource === 'tasks') qc.invalidateQueries({ queryKey: ['projects'] });
  }
}
