const mongoose = require('mongoose');
const Migration = require('../models/Migration');
const User = require('../models/User');
const Organisation = require('../models/Organisation');
const Membership = require('../models/Membership');
const Project = require('../models/Project');
const { syncUserLegacyFields } = require('./access');

/**
 * Versioned, idempotent data migrations. Each runs once per database (tracked in the `migrations`
 * collection) on server start, or with `npm run migrate`. They only add data; nothing existing is removed.
 */
const MIGRATIONS = [
  {
    key: '2026-11-29-001-organisation-memberships',
    description:
      'Create per-organisation memberships from the old global roles. Old admins could see every ' +
      'organisation, so they become admins of all of them; old users become users of their organisations ' +
      'and of the organisation of every project they were assigned to.',
    async up() {
      const orgs = await Organisation.find().select('_id').lean();
      const users = await User.find().select('_id role organisations').lean();
      const projects = await Project.find().select('organisation assignedUsers').lean();
      const ops = [];
      const add = (user, organisation, role) =>
        ops.push({
          updateOne: {
            filter: { user, organisation },
            update: { $setOnInsert: { user, organisation, role, status: 'active' } },
            upsert: true,
          },
        });

      for (const u of users) {
        if (u.role === 'admin') orgs.forEach((o) => add(u._id, o._id, 'admin'));
        else (u.organisations || []).forEach((orgId) => add(u._id, orgId, 'user'));
      }
      for (const p of projects) (p.assignedUsers || []).forEach((userId) => add(userId, p.organisation, 'user'));

      if (ops.length) await Membership.bulkWrite(ops, { ordered: false });
      await syncUserLegacyFields(users.map((u) => u._id));
      return { users: users.length, upserts: ops.length };
    },
  },
  {
    key: '2026-11-29-002-task-scope-defaults',
    description: 'Give existing tasks the new default fields (priority, subtasks) and existing files their type.',
    async up() {
      const db = mongoose.connection.db;
      const tasks = await db
        .collection('tasks')
        .updateMany({ priority: { $exists: false } }, { $set: { priority: 'Medium', subtasks: [], organisation: null } });
      const meetings = await db.collection('meetings').updateMany({ organisation: { $exists: false } }, { $set: { organisation: null } });
      const files = await db
        .collection('projectfiles')
        .updateMany(
          { mimeType: { $exists: false } },
          { $set: { mimeType: 'application/pdf', extension: 'pdf', storage: 'cloudinary', deliveryType: 'upload' } }
        );
      return { tasks: tasks.modifiedCount, meetings: meetings.modifiedCount, files: files.modifiedCount };
    },
  },
];

async function runMigrations({ log = console.log } = {}) {
  const done = new Set((await Migration.find().select('key').lean()).map((m) => m.key));
  for (const migration of MIGRATIONS) {
    if (done.has(migration.key)) continue;
    log(`[migrate] Running ${migration.key}`);
    const result = await migration.up();
    await Migration.create({ key: migration.key, result });
    log(`[migrate] Done ${migration.key}: ${JSON.stringify(result)}`);
  }
}

module.exports = { runMigrations, MIGRATIONS };

// `npm run migrate`
if (require.main === module) {
  // eslint-disable-next-line global-require
  const env = require('../config/env');
  (async () => {
    try {
      await mongoose.connect(env.mongoUri);
      await runMigrations();
      console.log('[migrate] All migrations applied.');
    } catch (err) {
      console.error('[migrate] Failed:', err);
      process.exitCode = 1;
    } finally {
      await mongoose.disconnect();
    }
  })();
}
