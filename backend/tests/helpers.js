/* Test harness: boots the real Express app against a throwaway MongoDB database. */
process.env.MONGO_URI = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/overload_test';
process.env.JWT_SECRET = 'test-secret-'.padEnd(64, 'x');
process.env.NODE_ENV = 'test';
process.env.FILE_STORAGE = 'local';
process.env.LOCAL_UPLOAD_DIR = require('node:path').join(require('node:os').tmpdir(), `overload-test-uploads-${process.pid}`);
process.env.ADMIN_EMAIL = 'owner@overload.test';
process.env.ADMIN_PASSWORD = 'OwnerPass123!';
process.env.ADMIN_NAME = 'Owner';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.APP_URL = 'http://localhost:5173';
// No email provider in tests: invitations fall back to returning the link.
process.env.RESEND_API_KEY = '';
process.env.SMTP_HOST = '';
process.env.CLOUDINARY_CLOUD_NAME = '';

const mongoose = require('mongoose');
const app = require('../app');
const { seedOrganisations, seedAdmin, seedChecklistTemplates } = require('../utils/seed');
const { runMigrations } = require('../utils/migrations');
const { attachRealtime, closeRealtime } = require('../utils/realtime');

let server;
let base;

async function start() {
  await mongoose.connect(process.env.MONGO_URI);
  await mongoose.connection.db.dropDatabase();
  await seedOrganisations();
  await runMigrations({ log: () => {} });
  await seedChecklistTemplates();
  await seedAdmin();
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  attachRealtime(server);
  base = `http://127.0.0.1:${server.address().port}/api`;
}

const origin = () => base.replace(/\/api$/, '');

async function stop() {
  closeRealtime();
  await new Promise((resolve) => server.close(resolve));
  await mongoose.connection.db.dropDatabase();
  await mongoose.disconnect();
  require('node:fs').rmSync(process.env.LOCAL_UPLOAD_DIR, { recursive: true, force: true });
}

/** Minimal JSON client: call(token, 'POST', '/path', body) → { status, body, headers } */
async function call(token, method, path, body) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(base + path, { method, headers, body: payload });
  const type = res.headers.get('content-type') || '';
  const data = type.includes('application/json') ? await res.json() : Buffer.from(await res.arrayBuffer());
  return { status: res.status, body: data, headers: res.headers };
}

async function login(email, password) {
  const res = await call(null, 'POST', '/auth/login', { email, password });
  if (res.status !== 200) throw new Error(`login ${email} failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.token;
}

module.exports = { start, stop, call, login, origin };
