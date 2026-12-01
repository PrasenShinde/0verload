/**
 * Local development only: creates demo accounts that exercise per-organisation roles.
 *   npm run seed:demo
 * Accounts (password DEMO_PASSWORD, default "DemoPass123!"):
 *   prasen@demo.test  admin of Rubik's Work, member of Logica Work
 *   lina@demo.test    admin of Logica Work
 *   uma@demo.test     member of Rubik's Work
 * Refuses to run when NODE_ENV=production.
 */
const mongoose = require('mongoose');
const env = require('../config/env');
const Organisation = require('../models/Organisation');
const User = require('../models/User');
const Membership = require('../models/Membership');
const { syncUserLegacyFields } = require('./access');

const PASSWORD = process.env.DEMO_PASSWORD || 'DemoPass123!';
const DEMO = [
  { name: 'Prasen Demo', email: 'prasen@demo.test', roles: { 'rubiks-work': 'admin', 'logica-work': 'user' } },
  { name: 'Lina Demo', email: 'lina@demo.test', roles: { 'logica-work': 'admin' } },
  { name: 'Uma Demo', email: 'uma@demo.test', roles: { 'rubiks-work': 'user' } },
];

(async () => {
  if (env.isProduction) {
    console.error('[seed:demo] Refusing to create demo accounts in production.');
    process.exit(1);
  }
  try {
    await mongoose.connect(env.mongoUri);
    const orgs = Object.fromEntries((await Organisation.find()).map((o) => [o.slug, o]));
    for (const d of DEMO) {
      let user = await User.findOne({ email: d.email });
      if (!user) user = await User.create({ name: d.name, email: d.email, passwordHash: await User.hashPassword(PASSWORD) });
      for (const [slug, role] of Object.entries(d.roles)) {
        if (!orgs[slug]) continue;
        await Membership.updateOne(
          { user: user._id, organisation: orgs[slug]._id },
          { $set: { role, status: 'active' } },
          { upsert: true }
        );
      }
      await syncUserLegacyFields(user._id);
      console.log(`[seed:demo] ${d.email} ready`);
    }
  } catch (err) {
    console.error('[seed:demo] Failed:', err.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
})();
