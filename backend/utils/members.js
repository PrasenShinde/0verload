const Project = require('../models/Project');

/**
 * Returns the subset of `userIds` that `scope.memberIds()` allows (for a project: its members
 * plus the organisation's admins; for an organisation workspace: its admins).
 * Order is preserved, duplicates removed.
 */
async function filterScopeMembers(scope, userIds = []) {
  const unique = [...new Set(userIds.filter(Boolean).map(String))];
  if (!unique.length) return [];
  const allowed = new Set(await scope.memberIds());
  return unique.filter((id) => allowed.has(id));
}

async function isScopeMember(scope, userId) {
  if (!userId) return true;
  const [ok] = await filterScopeMembers(scope, [userId]);
  return Boolean(ok);
}

/** Bumps project.updatedAt so "recently active" sorting reflects task/file/meeting changes. */
function touchProject(projectId) {
  return Project.updateOne({ _id: projectId }, { $set: { updatedAt: new Date() } }, { timestamps: false });
}

module.exports = { filterScopeMembers, isScopeMember, touchProject };
