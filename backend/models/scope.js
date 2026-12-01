const { Schema } = require('mongoose');

/**
 * Shared "scope" for records that can live in a project or directly in an organisation
 * (tasks, meetings, notes, calendar events). Exactly one of the two is set:
 * - project-level records: `project` set, `organisation` null
 * - organisation-level records: `organisation` set, `project` null
 * Keeping them on the same collections means one set of controllers serves both levels,
 * while the filter ({ project } vs { organisation, project: null }) keeps the data separate.
 */
const scopeFields = {
  project: { type: Schema.Types.ObjectId, ref: 'Project', default: null, index: true },
  organisation: { type: Schema.Types.ObjectId, ref: 'Organisation', default: null, index: true },
};

function applyScope(schema) {
  schema.add(scopeFields);
  schema.pre('validate', function checkScope(next) {
    const count = Number(Boolean(this.project)) + Number(Boolean(this.organisation));
    if (count !== 1) return next(new Error('A record must belong to exactly one project or organisation'));
    next();
  });
}

module.exports = { applyScope };
