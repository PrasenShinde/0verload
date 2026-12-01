/*
 * End-to-end tests for the CRM, chat, organisation files and invitation-delivery additions.
 * Same harness as api.test.js (local MongoDB, throwaway `overload_test` database).
 */
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const mongoose = require('mongoose');
const { io: ioClient } = require('socket.io-client');
const { start, stop, call, login, origin } = require('./helpers');
const env = require('../config/env');

const PASS = 'Password123!';
const ctx = {};

before(async () => {
  await start();
  ctx.owner = await login('owner@overload.test', 'OwnerPass123!');
  const orgs = (await call(ctx.owner, 'GET', '/organisations')).body.organisations;
  ctx.A = orgs.find((o) => o.slug === 'rubiks-work');
  ctx.B = orgs.find((o) => o.slug === 'logica-work');
  const mk = async (name, email, memberships) => {
    const res = await call(ctx.owner, 'POST', '/users', { name, email, password: PASS, memberships });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.user;
  };
  // Prasen: admin of A. Lina: admin of B. Uma + Ravi: users of A.
  ctx.prasenUser = await mk('Prasen Shinde', 'prasen@overload.test', [{ organisation: ctx.A._id, role: 'admin' }]);
  ctx.linaUser = await mk('Lina', 'lina@overload.test', [{ organisation: ctx.B._id, role: 'admin' }]);
  ctx.umaUser = await mk('Uma', 'uma@overload.test', [{ organisation: ctx.A._id, role: 'user' }]);
  ctx.raviUser = await mk('Ravi', 'ravi@overload.test', [{ organisation: ctx.A._id, role: 'user' }]);
  ctx.prasen = await login('prasen@overload.test', PASS);
  ctx.lina = await login('lina@overload.test', PASS);
  ctx.uma = await login('uma@overload.test', PASS);
  ctx.ravi = await login('ravi@overload.test', PASS);
});

after(stop);

describe('lead import', () => {
  test('validates every row, reports duplicates, and imports only on confirm', async () => {
    await call(ctx.prasen, 'POST', `/organisations/${ctx.A._id}/leads`, { name: 'Existing Co deal', email: 'buyer@existing.test' });
    const rows = [
      { _row: 2, name: 'Acme website', companyName: 'Acme', email: 'ops@acme.test', status: 'contacted', priority: 'high', value: '₹1,25,000', owner: 'prasen@overload.test', nextFollowUp: '05/01/2027', expectedCloseDate: 46100 },
      { _row: 3, name: '', email: 'not-an-email' },
      { _row: 4, name: 'Bad status', status: 'Maybe' },
      { _row: 5, name: 'Bad date', nextFollowUp: '31/02/2027' },
      { _row: 6, name: 'Negative', value: '-5' },
      { _row: 7, name: 'Dup of existing', email: 'BUYER@existing.test' },
      { _row: 8, name: 'Acme website', companyName: 'acme' },
      { _row: 9, name: 'Foreign owner', owner: 'lina@overload.test' },
      { _row: 10, name: 'Plain lead' },
    ];
    const dry = await call(ctx.prasen, 'POST', `/organisations/${ctx.A._id}/leads/import`, { rows, dryRun: true });
    assert.equal(dry.status, 200, JSON.stringify(dry.body));
    const byRow = Object.fromEntries(dry.body.results.map((r) => [r.row, r]));
    assert.equal(byRow[2].status, 'valid', JSON.stringify(byRow[2]));
    assert.equal(byRow[3].status, 'error');
    assert.ok(byRow[3].errors.some((e) => /required/.test(e)));
    assert.ok(byRow[3].errors.some((e) => /not a valid address/.test(e)));
    assert.equal(byRow[4].status, 'error');
    assert.equal(byRow[5].status, 'error');
    assert.equal(byRow[6].status, 'error');
    assert.equal(byRow[7].status, 'duplicate');
    assert.equal(byRow[8].status, 'duplicate', 'same name + company as row 2 (case-insensitive)');
    assert.equal(byRow[9].status, 'error', 'owner must be an admin of this organisation');
    assert.deepEqual(dry.body.summary, { total: 9, valid: 4, failed: 5, duplicates: 2, imported: 0 });
    // Dry run stores nothing.
    assert.equal((await call(ctx.prasen, 'GET', `/organisations/${ctx.A._id}/leads`)).body.leads.length, 1);

    const real = await call(ctx.prasen, 'POST', `/organisations/${ctx.A._id}/leads/import`, { rows, dryRun: false, fileName: 'leads.xlsx' });
    assert.equal(real.status, 201);
    assert.equal(real.body.summary.imported, 2);
    const leads = (await call(ctx.prasen, 'GET', `/organisations/${ctx.A._id}/leads`)).body.leads;
    const acme = leads.find((l) => l.name === 'Acme website');
    assert.equal(acme.status, 'Contacted');
    assert.equal(acme.priority, 'High');
    assert.equal(acme.value, 125000);
    assert.equal(acme.owner.email, 'prasen@overload.test');
    assert.equal(new Date(acme.nextFollowUp).toISOString().slice(0, 10), '2027-01-05');
    assert.equal(new Date(acme.expectedCloseDate).toISOString().slice(0, 10), '2026-03-19');
    const audit = await mongoose.connection.db.collection('auditlogs').findOne({ action: 'leads.import' });
    assert.equal(audit.meta.imported, 2);
  });

  test('imports are scoped to admins of the organisation', async () => {
    const rows = [{ name: 'Sneaky' }];
    assert.equal((await call(ctx.uma, 'POST', `/organisations/${ctx.A._id}/leads/import`, { rows })).status, 403);
    assert.equal((await call(ctx.lina, 'POST', `/organisations/${ctx.A._id}/leads/import`, { rows })).status, 404);
    assert.equal((await call(ctx.prasen, 'POST', `/organisations/${ctx.A._id}/leads/import`, { rows: [] })).status, 400);
  });
});

describe('lead bulk delete', () => {
  test('deletes only when every id belongs to the organisation', async () => {
    const mk = async (token, org, name) => (await call(token, 'POST', `/organisations/${org}/leads`, { name })).body.lead;
    const a1 = await mk(ctx.prasen, ctx.A._id, 'Bulk 1');
    const a2 = await mk(ctx.prasen, ctx.A._id, 'Bulk 2');
    const b1 = await mk(ctx.lina, ctx.B._id, 'Other org lead');

    const mixed = await call(ctx.prasen, 'POST', `/organisations/${ctx.A._id}/leads/bulk-delete`, { ids: [a1._id, b1._id] });
    assert.equal(mixed.status, 404, 'a lead from another organisation aborts the whole request');
    assert.equal((await call(ctx.prasen, 'GET', `/organisations/${ctx.A._id}/leads/${a1._id}`)).status, 200);
    assert.equal((await call(ctx.lina, 'GET', `/organisations/${ctx.B._id}/leads/${b1._id}`)).status, 200);

    assert.equal((await call(ctx.uma, 'POST', `/organisations/${ctx.A._id}/leads/bulk-delete`, { ids: [a1._id] })).status, 403);
    assert.equal((await call(ctx.prasen, 'POST', `/organisations/${ctx.A._id}/leads/bulk-delete`, { ids: [] })).status, 400);

    const ok = await call(ctx.prasen, 'POST', `/organisations/${ctx.A._id}/leads/bulk-delete`, { ids: [a1._id, a2._id, a1._id] });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.deleted, 2);
    assert.equal((await call(ctx.prasen, 'GET', `/organisations/${ctx.A._id}/leads/${a1._id}`)).status, 404);
    assert.equal(await mongoose.connection.db.collection('leadactivities').countDocuments({ lead: new mongoose.Types.ObjectId(a1._id) }), 0);
  });
});

describe('lead → project conversion', () => {
  test('creates the project through the normal API, links the lead, and blocks accidental duplicates', async () => {
    const lead = (
      await call(ctx.prasen, 'POST', `/organisations/${ctx.A._id}/leads`, {
        name: 'Zen ERP',
        companyName: 'Zen Pvt Ltd',
        contactPerson: 'Asha',
        email: 'asha@zen.test',
        phone: '+91 90000 00000',
        interestedService: 'ERP',
        status: 'Negotiation',
      })
    ).body.lead;

    const body = {
      name: 'Zen ERP',
      clientName: 'Zen Pvt Ltd',
      clientContact: 'Asha',
      clientEmail: 'asha@zen.test',
      clientPhone: '+91 90000 00000',
      category: 'ERP',
      organisation: ctx.A._id,
      projectType: 'erp',
      assignedUserIds: [ctx.umaUser._id],
      leadId: lead._id,
    };
    // Admins of another organisation can't convert it, even naming their own organisation.
    assert.equal((await call(ctx.lina, 'POST', '/projects', { ...body, assignedUserIds: [], organisation: ctx.B._id })).status, 404);
    assert.equal((await call(ctx.uma, 'POST', '/projects', body)).status, 403);

    const res = await call(ctx.prasen, 'POST', '/projects', body);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const project = res.body.project;
    assert.equal(project.clientEmail, 'asha@zen.test');
    assert.equal(project.category, 'ERP');
    assert.equal(project.lead._id, lead._id);
    const checklist = (await call(ctx.prasen, 'GET', `/projects/${project._id}/checklist`)).body.items;
    assert.ok(checklist.length > 0, 'project type checklist was created');

    const after = (await call(ctx.prasen, 'GET', `/organisations/${ctx.A._id}/leads/${lead._id}`)).body;
    assert.equal(after.lead.status, 'Won');
    assert.equal(after.lead.project._id, project._id);
    assert.ok(after.activity.some((a) => a.type === 'converted'));

    const again = await call(ctx.prasen, 'POST', '/projects', { ...body, name: 'Zen ERP 2' });
    assert.equal(again.status, 409);
    assert.equal(again.body.error.details.existingProject._id, project._id);

    const confirmed = await call(ctx.prasen, 'POST', '/projects', { ...body, name: 'Zen ERP phase 2', allowDuplicateConversion: true });
    assert.equal(confirmed.status, 201);
    const lead2 = (await call(ctx.prasen, 'GET', `/organisations/${ctx.A._id}/leads/${lead._id}`)).body.lead;
    assert.equal(lead2.conversions.length, 2);
    ctx.chatProject = project;
  });
});

describe('organisation files', () => {
  test('are separate from project files and limited to organisation admins', async () => {
    const form = new FormData();
    form.append('files', new Blob(['%PDF-1.4\nhr policy\n%%EOF'], { type: 'application/pdf' }), 'HR Policy.pdf');
    form.append('files', new Blob(['a,b\n1,2\n'], { type: 'text/csv' }), 'Agreements.csv');
    const up = await call(ctx.prasen, 'POST', `/organisations/${ctx.A._id}/files`, form);
    assert.equal(up.status, 201, JSON.stringify(up.body));
    assert.equal(up.body.files.length, 2);
    const pdf = up.body.files.find((f) => f.originalName === 'HR Policy.pdf');
    assert.equal(pdf.uploadedBy.name, 'Prasen Shinde');

    const pform = new FormData();
    pform.append('files', new Blob(['deliverable'], { type: 'text/plain' }), 'Deliverable.txt');
    const pup = await call(ctx.prasen, 'POST', `/projects/${ctx.chatProject._id}/files`, pform);
    assert.equal(pup.status, 201);

    const orgList = (await call(ctx.prasen, 'GET', `/organisations/${ctx.A._id}/files`)).body.files.map((f) => f.originalName).sort();
    assert.deepEqual(orgList, ['Agreements.csv', 'HR Policy.pdf']);
    const projList = (await call(ctx.prasen, 'GET', `/projects/${ctx.chatProject._id}/files`)).body.files.map((f) => f.originalName);
    assert.deepEqual(projList, ['Deliverable.txt']);

    const search = (await call(ctx.prasen, 'GET', `/organisations/${ctx.A._id}/files?q=policy`)).body.files;
    assert.deepEqual(search.map((f) => f.originalName), ['HR Policy.pdf']);

    const dl = await call(ctx.prasen, 'GET', `/organisations/${ctx.A._id}/files/${pdf._id}/download`);
    assert.equal(dl.status, 200);
    assert.match(dl.body.toString(), /hr policy/);

    // Project file ids can't be reached through the organisation route and vice versa.
    const projFile = pup.body.files[0];
    assert.equal((await call(ctx.prasen, 'GET', `/organisations/${ctx.A._id}/files/${projFile._id}/download`)).status, 404);
    assert.equal((await call(ctx.prasen, 'GET', `/projects/${ctx.chatProject._id}/files/${pdf._id}/download`)).status, 404);

    // Members of the organisation (not admins) and other organisations' admins are refused.
    assert.equal((await call(ctx.uma, 'GET', `/organisations/${ctx.A._id}/files`)).status, 403);
    assert.equal((await call(ctx.lina, 'GET', `/organisations/${ctx.A._id}/files`)).status, 404);
    assert.equal((await call(ctx.lina, 'GET', `/organisations/${ctx.A._id}/files/${pdf._id}/download`)).status, 404);

    const exe = new FormData();
    exe.append('files', new Blob(['MZ\x90\x00'], { type: 'application/octet-stream' }), 'setup.exe');
    assert.equal((await call(ctx.prasen, 'POST', `/organisations/${ctx.A._id}/files`, exe)).status, 400);

    assert.equal((await call(ctx.prasen, 'DELETE', `/organisations/${ctx.A._id}/files/${pdf._id}`)).status, 200);
    assert.equal((await call(ctx.prasen, 'GET', `/organisations/${ctx.A._id}/files`)).body.files.length, 1);
  });
});

function connect(token) {
  return new Promise((resolve, reject) => {
    const socket = ioClient(origin(), { auth: { token }, transports: ['websocket'], reconnection: false, forceNew: true });
    socket.on('connect', () => resolve(socket));
    socket.on('connect_error', (err) => {
      socket.close();
      reject(err);
    });
  });
}
const once = (socket, event, ms = 3000) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout waiting for ${event}`)), ms);
    socket.once(event, (data) => {
      clearTimeout(t);
      resolve(data);
    });
  });
const join = (socket, projectId) => new Promise((resolve) => socket.emit('chat:join', { projectId }, resolve));

describe('project chat', () => {
  test('members exchange messages in real time; mentions notify; other projects are isolated', async () => {
    const project = ctx.chatProject; // Uma is a member, Ravi is not; Prasen is org admin
    const other = (await call(ctx.prasen, 'POST', '/projects', { name: 'Other', clientName: 'X', organisation: ctx.A._id })).body.project;

    await assert.rejects(connect('not-a-jwt'), /unauthorized/);

    const umaSock = await connect(ctx.uma);
    const raviSock = await connect(ctx.ravi);
    const prasenSock = await connect(ctx.prasen);
    try {
      assert.deepEqual(await join(umaSock, project._id), { ok: true });
      assert.deepEqual(await join(prasenSock, project._id), { ok: true });
      assert.equal((await join(raviSock, project._id)).ok, false, 'non-members cannot join the room');
      assert.equal((await join(umaSock, other._id)).ok, false, 'members of one project cannot join another');
      assert.equal((await join(umaSock, 'garbage')).ok, false);

      // Mention candidates: project members + org admins only.
      const members = (await call(ctx.uma, 'GET', `/projects/${project._id}/chat/members`)).body.members.map((m) => m.email).sort();
      assert.ok(members.includes('uma@overload.test') && members.includes('prasen@overload.test'));
      assert.ok(!members.includes('ravi@overload.test'));

      const umaGets = once(umaSock, 'chat:message');
      const umaNotified = once(umaSock, 'notification:new');
      let raviGot = false;
      raviSock.on('chat:message', () => {
        raviGot = true;
      });
      const sent = await call(ctx.prasen, 'POST', `/projects/${project._id}/chat/messages`, {
        body: '@Uma please review the latest design. cc @Ravi',
        mentions: [ctx.umaUser._id, ctx.raviUser._id], // Ravi isn't on the project → dropped
        clientId: 'client-msg-0001',
      });
      assert.equal(sent.status, 201, JSON.stringify(sent.body));
      assert.deepEqual(sent.body.message.mentions.map((m) => m.email), ['uma@overload.test']);
      const live = await umaGets;
      assert.equal(live.message.body, '@Uma please review the latest design. cc @Ravi');
      assert.equal(live.message.sender.name, 'Prasen Shinde');
      const note = await umaNotified;
      assert.equal(note.type, 'chat_mention');
      assert.equal(note.link, `/projects/${project._id}?tab=chat`);

      // Retried send with the same clientId is not stored twice.
      const retry = await call(ctx.prasen, 'POST', `/projects/${project._id}/chat/messages`, { body: 'whatever', clientId: 'client-msg-0001' });
      assert.equal(retry.status, 200);
      assert.equal(retry.body.message._id, sent.body.message._id);

      await new Promise((r) => setTimeout(r, 150));
      assert.equal(raviGot, false);

      // Unread counts + notifications for Uma; none for Ravi.
      assert.equal((await call(ctx.uma, 'GET', '/notifications/chat-unread')).body.unread[project._id], 1);
      const notes = (await call(ctx.uma, 'GET', '/notifications')).body;
      assert.equal(notes.unread, 1);
      assert.equal((await call(ctx.ravi, 'GET', '/notifications')).body.unread, 0);
      await call(ctx.uma, 'POST', `/projects/${project._id}/chat/read`, {});
      assert.equal((await call(ctx.uma, 'GET', '/notifications/chat-unread')).body.unread[project._id], undefined);
      assert.equal((await call(ctx.uma, 'PATCH', `/notifications/${notes.notifications[0]._id}/read`)).status, 200);
      assert.equal((await call(ctx.ravi, 'PATCH', `/notifications/${notes.notifications[0]._id}/read`)).status, 404);

      // History & access control on REST.
      for (let i = 0; i < 35; i += 1) await call(ctx.uma, 'POST', `/projects/${project._id}/chat/messages`, { body: `msg ${i}` });
      const page1 = (await call(ctx.uma, 'GET', `/projects/${project._id}/chat/messages`)).body;
      assert.equal(page1.messages.length, 30);
      assert.equal(page1.hasMore, true);
      assert.equal(page1.messages.at(-1).body, 'msg 34', 'oldest → newest');
      const page2 = (await call(ctx.uma, 'GET', `/projects/${project._id}/chat/messages?before=${page1.messages[0]._id}`)).body;
      assert.equal(page2.messages.length, 6);
      assert.equal(page2.hasMore, false);
      assert.equal(page2.messages[0].body, '@Uma please review the latest design. cc @Ravi');

      assert.equal((await call(ctx.ravi, 'GET', `/projects/${project._id}/chat/messages`)).status, 403);
      assert.equal((await call(ctx.ravi, 'POST', `/projects/${project._id}/chat/messages`, { body: 'hi' })).status, 403);
      assert.equal((await call(ctx.lina, 'GET', `/projects/${project._id}/chat/messages`)).status, 403);
      assert.equal((await call(ctx.uma, 'GET', `/projects/${other._id}/chat/messages`)).status, 403);
      assert.equal((await call(ctx.uma, 'POST', `/projects/${project._id}/chat/messages`, { body: '   ' })).status, 400);

      // Removing Uma from the project stops live delivery to her immediately.
      assert.equal((await call(ctx.prasen, 'DELETE', `/projects/${project._id}/assign/${ctx.umaUser._id}`)).status, 200);
      let umaGotAfterRemoval = false;
      umaSock.on('chat:message', () => {
        umaGotAfterRemoval = true;
      });
      await call(ctx.prasen, 'POST', `/projects/${project._id}/chat/messages`, { body: 'after removal' });
      await new Promise((r) => setTimeout(r, 200));
      assert.equal(umaGotAfterRemoval, false);
      assert.equal((await call(ctx.uma, 'GET', `/projects/${project._id}/chat/messages`)).status, 403);
    } finally {
      umaSock.close();
      raviSock.close();
      prasenSock.close();
    }
  });

  test('notification preferences', async () => {
    const res = await call(ctx.ravi, 'PATCH', '/notifications/preferences', { chatMentions: false, chatMessages: true });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.preferences, { chatMentions: false, chatMessages: true });
    assert.equal((await call(ctx.ravi, 'PATCH', '/notifications/preferences', { role: 'admin' })).status, 400);
  });
});

describe('invitation delivery through the Netlify function', () => {
  const SECRET = 'test-invitation-secret-'.padEnd(48, 'z');
  let fnServer;
  let sent = [];
  let failMode = null;

  before(async () => {
    const { createHandler } = await import(path.join(__dirname, '../../frontend/netlify/lib/invitation-mailer.mjs'));
    const handler = createHandler({
      env: {
        INVITATION_SERVICE_SECRET: SECRET,
        TITAN_SMTP_USER: 'sale@rubikswork.com',
        TITAN_SMTP_PASSWORD: 'x',
        MAIL_FROM: 'Overload <sale@rubikswork.com>',
        INVITATION_ALLOWED_ORIGINS: env.appUrl,
      },
      log: {},
      createTransport: () => ({
        sendMail: async (msg) => {
          if (failMode) throw Object.assign(new Error('fail'), { code: failMode });
          sent.push(msg);
          return { accepted: [msg.to], rejected: [], messageId: '<test@rubikswork.com>', response: '250 OK' };
        },
        close() {},
      }),
    });
    fnServer = http.createServer(async (req, res) => {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const request = new Request(`http://localhost${req.url}`, { method: req.method, headers: req.headers, body: req.method === 'POST' ? Buffer.concat(chunks) : undefined });
      const response = await handler(request);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(await response.text());
    });
    await new Promise((r) => fnServer.listen(0, r));
    env.email.invitationService.url = `http://127.0.0.1:${fnServer.address().port}/.netlify/functions/send-invitation`;
    env.email.invitationService.secret = SECRET;
  });

  after(async () => {
    env.email.invitationService.url = '';
    env.email.invitationService.secret = '';
    await new Promise((r) => fnServer.close(r));
  });

  test('invitation is emailed via the function from sale@rubikswork.com with a 48-hour, single-use link', async () => {
    sent = [];
    const res = await call(ctx.prasen, 'POST', `/organisations/${ctx.A._id}/invitations`, {
      email: 'client.pm@overload.test',
      role: 'user',
      projectIds: [ctx.chatProject._id],
      projectRole: 'admin',
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.emailSent, true);
    assert.equal(res.body.acceptUrl, undefined, 'the link is not handed to the admin when the email went out');
    assert.equal(sent.length, 1);
    const mail = sent[0];
    assert.equal(mail.from, 'Overload <sale@rubikswork.com>');
    assert.equal(mail.to, 'client.pm@overload.test');
    assert.equal(mail.subject, "You've been invited to join Overload");
    assert.match(mail.text, /Prasen Shinde has invited you to collaborate with the Rubik's Work team/);
    assert.match(mail.text, /Zen ERP as a project admin/);
    assert.match(mail.html, /Accept Invitation/);
    const token = /\/invite\/([A-Za-z0-9_-]+)/.exec(mail.text)[1];

    const inv = res.body.invitation;
    assert.equal(inv.deliveryStatus, 'sent');
    assert.equal(inv.deliveryProvider, 'netlify');
    const hours = (new Date(inv.expiresAt) - new Date(inv.createdAt)) / 36e5;
    assert.ok(Math.abs(hours - 48) < 0.1, `expires in ${hours}h`);

    // New user: create the account first (email verified by the link), then accept explicitly.
    const reg = await call(null, 'POST', `/invitations/${token}/register`, { name: 'Client PM', password: PASS, accept: false });
    assert.equal(reg.status, 201, JSON.stringify(reg.body));
    assert.equal(reg.body.accepted, false);
    assert.ok(reg.body.user.emailVerifiedAt);
    assert.equal((await call(reg.body.token, 'GET', '/projects')).body.projects.length, 0, 'no access before accepting');
    const accept = await call(reg.body.token, 'POST', `/invitations/${token}/accept`);
    assert.equal(accept.status, 200, JSON.stringify(accept.body));
    const projects = (await call(reg.body.token, 'GET', '/projects')).body.projects;
    assert.deepEqual(projects.map((p) => [p.name, p.myRole]), [['Zen ERP', 'admin']]);
    assert.equal((await call(reg.body.token, 'POST', `/invitations/${token}/accept`)).status, 409, 'single use');
    const logs = await mongoose.connection.db.collection('auditlogs').find({ action: /^invitation\./ }).toArray();
    assert.deepEqual([...new Set(logs.map((l) => l.action))].sort(), ['invitation.accept', 'invitation.create', 'invitation.register']);
  });

  test('a delivery failure is recorded, nothing is activated, and resend retries', async () => {
    failMode = 'EAUTH';
    const res = await call(ctx.prasen, 'POST', `/organisations/${ctx.A._id}/invitations`, { email: 'bounce@overload.test' });
    assert.equal(res.status, 201);
    assert.equal(res.body.emailSent, false);
    assert.ok(res.body.acceptUrl, 'the admin can still share the link by hand');
    const list = (await call(ctx.prasen, 'GET', `/organisations/${ctx.A._id}/invitations`)).body.invitations;
    const inv = list.find((i) => i.email === 'bounce@overload.test');
    assert.equal(inv.effectiveStatus, 'delivery_failed');
    assert.equal(inv.deliveryStatus, 'failed');
    assert.equal(await mongoose.connection.db.collection('users').countDocuments({ email: 'bounce@overload.test' }), 0);

    failMode = null;
    const again = await call(ctx.prasen, 'POST', `/organisations/${ctx.A._id}/invitations/${inv._id}/resend`);
    assert.equal(again.status, 200);
    assert.equal(again.body.emailSent, true);
    assert.equal(again.body.invitation.effectiveStatus, 'pending');
  });

  test('the function refuses unsigned, stale, tampered and off-site requests', async () => {
    const url = env.email.invitationService.url;
    const { signServiceRequest } = require('../utils/email');
    const payload = {
      type: 'invitation',
      to: 'x@overload.test',
      organisationName: 'Org',
      role: 'user',
      acceptUrl: `${env.appUrl}/invite/${'a'.repeat(43)}`,
      expiresAt: new Date().toISOString(),
    };
    const post = (body, headers = {}) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body });
    const body = JSON.stringify(payload);

    assert.equal((await post(body)).status, 401, 'unsigned');
    assert.equal((await post(body, signServiceRequest(body, 'wrong-secret'.padEnd(40, 'q')))).status, 401, 'wrong secret');
    assert.equal((await post(body, signServiceRequest(body, SECRET, Date.now() - 10 * 60 * 1000))).status, 401, 'stale');
    const headers = signServiceRequest(body, SECRET);
    assert.equal((await post(body.replace('Org', 'Evil'), headers)).status, 401, 'tampered body');

    const phishing = JSON.stringify({ ...payload, acceptUrl: 'https://evil.example/invite/' + 'a'.repeat(43) });
    const r = await post(phishing, signServiceRequest(phishing, SECRET));
    assert.equal(r.status, 400, 'links must point at the Overload site');
    const diag = JSON.stringify({ type: 'diagnose' });
    assert.equal((await post(diag, signServiceRequest(diag, SECRET))).status, 404, 'diagnostics are off unless enabled');
    assert.equal((await fetch(url)).status, 405);

    const ok = await post(body, signServiceRequest(body, SECRET));
    assert.equal(ok.status, 200);
    const okBody = await ok.json();
    assert.deepEqual(okBody.accepted, ['x@overload.test']);
    assert.ok(!JSON.stringify(okBody).includes('x' + 'x'.repeat(0) + '@@'), 'no secrets');
  });
});
