const mongoose = require('mongoose');
const env = require('../config/env');
const Organisation = require('../models/Organisation');
const User = require('../models/User');
const Membership = require('../models/Membership');
const ChecklistTemplate = require('../models/ChecklistTemplate');
const CHECKLIST_TEMPLATES = require('./checklistTemplates');
const { syncUserLegacyFields } = require('./access');

// Brand colours (HSL triplets). `ink` is the shade used for text, so light colours stay readable.
const ORGANISATIONS = [
  {
    name: "Rubik's Work",
    slug: 'rubiks-work',
    order: 1,
    theme: { primary: '221 83% 53%', foreground: '0 0% 100%', ink: '221 83% 45%' }, // blue
  },
  {
    name: 'Logica Work',
    slug: 'logica-work',
    order: 2,
    theme: { primary: '45 96% 53%', foreground: '232 38% 13%', ink: '35 92% 33%' }, // yellow
  },
  {
    name: 'Neutrinowork',
    slug: 'neutrinowork',
    order: 3,
    theme: { primary: '258 84% 63%', foreground: '0 0% 100%', ink: '258 70% 52%' }, // violet
  },
];

/** Idempotent: upserts the organisations by slug; sets the brand theme where one isn't stored yet. */
async function seedOrganisations() {
  for (const { theme, ...org } of ORGANISATIONS) {
    await Organisation.updateOne({ slug: org.slug }, { $set: org }, { upsert: true });
    await Organisation.updateOne({ slug: org.slug, 'theme.primary': { $exists: false } }, { $set: { theme } });
  }
  return Organisation.find().sort({ order: 1 });
}

/** Inserts checklist templates that don't exist yet (edits made in the DB are kept). */
async function seedChecklistTemplates() {
  for (const template of CHECKLIST_TEMPLATES) {
    await ChecklistTemplate.updateOne({ key: template.key }, { $setOnInsert: template }, { upsert: true });
  }
}

async function grantAdminEverywhere(userId) {
  const orgs = await Organisation.find().select('_id').lean();
  await Membership.bulkWrite(
    orgs.map((o) => ({
      updateOne: {
        filter: { user: userId, organisation: o._id },
        update: { $set: { role: 'admin', status: 'active' } },
        upsert: true,
      },
    }))
  );
  await syncUserLegacyFields(userId);
}

/**
 * Creates the default admin from ADMIN_EMAIL / ADMIN_PASSWORD (admin of every seeded organisation)
 * if no user with that email exists. Pass { resetPassword: true } to force the password back to
 * ADMIN_PASSWORD and restore admin access to every organisation.
 */
async function seedAdmin({ resetPassword = false } = {}) {
  const { email, password, name } = env.admin;
  if (!email || !password) {
    console.warn('[seed] ADMIN_EMAIL / ADMIN_PASSWORD not set — skipping default admin.');
    return null;
  }

  const existing = await User.findOne({ email: email.toLowerCase() });
  if (existing) {
    if (resetPassword) {
      existing.passwordHash = await User.hashPassword(password);
      await existing.save();
      await grantAdminEverywhere(existing._id);
      console.log(`[seed] Admin ${email} already existed — password reset from env.`);
    }
    return existing;
  }

  const admin = await User.create({
    name,
    email,
    passwordHash: await User.hashPassword(password),
    role: 'admin',
    organisations: [],
  });
  await grantAdminEverywhere(admin._id);
  console.log(`[seed] Created default admin ${email}`);
  return admin;
}

module.exports = { seedOrganisations, seedAdmin, seedChecklistTemplates, ORGANISATIONS };

// `npm run seed`
if (require.main === module) {
  // eslint-disable-next-line global-require
  const { runMigrations } = require('./migrations');
  (async () => {
    try {
      await mongoose.connect(env.mongoUri);
      const orgs = await seedOrganisations();
      console.log(`[seed] Organisations ready: ${orgs.map((o) => o.name).join(', ')}`);
      await runMigrations();
      await seedChecklistTemplates();
      await seedAdmin({ resetPassword: process.argv.includes('--reset-admin') });
      console.log('[seed] Done.');
    } catch (err) {
      console.error('[seed] Failed:', err.message);
      process.exitCode = 1;
    } finally {
      await mongoose.disconnect();
    }
  })();
}
