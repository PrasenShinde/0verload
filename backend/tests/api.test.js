/*
 * End-to-end API tests for Overload: organisation-scoped roles, project roles, the shared
 * project/organisation modules, leads, checklists, file uploads and invitations.
 * Run with `npm test` (needs a local MongoDB; uses the `overload_test` database and drops it).
 */
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { start, stop, call, login } = require('./helpers');

const PASS = 'Password123!';
const ctx = {};

before(async () => {
  await start();
  ctx.owner = await login('owner@overload.test', 'OwnerPass123!');
  const orgs = (await call(ctx.owner, 'GET', '/organisations')).body.organisations;
  ctx.A = orgs.find((o) => o.slug === 'rubiks-work');
  ctx.B = orgs.find((o) => o.slug === 'logica-work');
  ctx.C = orgs.find((o) => o.slug === 'neutrinowork');

  const mk = async (name, email, memberships) => {
    const res = await call(ctx.owner, 'POST', '/users', { name, email, password: PASS, memberships });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.user;
  };
  // Prasen: admin of A, user of B. Lina: admin of B. Uma: user of A.
  ctx.prasenUser = await mk('Prasen', 'prasen@overload.test', [
    { organisation: ctx.A._id, role: 'admin' },
    { organisation: ctx.B._id, role: 'user' },
  ]);
  ctx.linaUser = await mk('Lina', 'lina@overload.test', [{ organisation: ctx.B._id, role: 'admin' }]);
  ctx.umaUser = await mk('Uma', 'uma@overload.test', [{ organisation: ctx.A._id, role: 'user' }]);
  ctx.prasen = await login('prasen@overload.test', PASS);
  ctx.lina = await login('lina@overload.test', PASS);
  ctx.uma = await login('uma@overload.test', PASS);
});

after(stop);

describe('organisation access', () => {
  test('admins only see organisations they belong to, with their role in each', async () => {
    const res = await call(ctx.prasen, 'GET', '/organisations');
    const roles = Object.fromEntries(res.body.organisations.map((o) => [o.slug, o.myRole]));
    assert.deepEqual(roles, { 'rubiks-work': 'admin', 'logica-work': 'user' });

    const lina = await call(ctx.lina, 'GET', '/organisations');
    assert.deepEqual(lina.body.organisations.map((o) => o.slug), ['logica-work']);
  });

  test('/auth/me reports per-organisation memberships', async () => {
    const me = await call(ctx.prasen, 'GET', '/auth/me');
    assert.equal(me.body.user.role, 'admin');
    assert.equal(me.body.user.memberships.length, 2);
  });

  test('other organisations are invisible by URL or API', async () => {
    assert.equal((await call(ctx.prasen, 'GET', `/organisations/${ctx.C._id}`)).status, 404);
    assert.equal((await call(ctx.prasen, 'GET', `/organisations/${ctx.C._id}/notes`)).status, 404);
    assert.equal((await call(ctx.prasen, 'GET', `/organisations/${ctx.C._id}/leads`)).status, 404);
  });

  test('user role in an organisation gives no admin rights there', async () => {
    assert.equal((await call(ctx.prasen, 'GET', `/organisations/${ctx.B._id}`)).status, 200);
    assert.equal((await call(ctx.prasen, 'GET', `/organisations/${ctx.B._id}/notes`)).status, 403);
    assert.equal((await call(ctx.prasen, 'GET', `/organisations/${ctx.B._id}/leads`)).status, 403);
    assert.equal((await call(ctx.prasen, 'GET', `/organisations/${ctx.B._id}/invitations`)).status, 403);
    const create = await call(ctx.prasen, 'POST', '/projects', { name: 'X', clientName: 'Y', organisation: ctx.B._id });
    assert.equal(create.status, 403);
  });

  test('regular users cannot reach organisation-level modules or Team & access', async () => {
    for (const path of ['notes', 'events', 'meetings', 'tasks', 'leads', 'members']) {
      assert.equal((await call(ctx.uma, 'GET', `/organisations/${ctx.A._id}/${path}`)).status, 403, path);
    }
    assert.equal((await call(ctx.uma, 'GET', '/users')).status, 403);
  });
});

describe('projects and project roles', () => {
  test('org admin creates a website project with its checklist template', async () => {
    const templates = (await call(ctx.prasen, 'GET', '/checklist-templates')).body.templates;
    const website = templates.find((t) => t.key === 'website');
    assert.ok(website && templates.some((t) => t.key === 'erp'));

    const checklist = [...website.items.slice(0, 14), 'Custom: domain transfer'];
    const res = await call(ctx.prasen, 'POST', '/projects', {
      name: 'Site A',
      clientName: 'Acme',
      organisation: ctx.A._id,
      projectType: 'website',
      checklist,
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.project.myRole, 'admin');
    ctx.siteA = res.body.project;

    const items = (await call(ctx.prasen, 'GET', `/projects/${ctx.siteA._id}/checklist`)).body.items;
    assert.equal(items.length, 15);
    assert.equal(items[14].title, 'Custom: domain transfer');
  });

  test('erp project without an edited checklist gets the template defaults', async () => {
    const res = await call(ctx.prasen, 'POST', '/projects', {
      name: 'ERP A',
      clientName: 'Beta',
      organisation: ctx.A._id,
      projectType: 'erp',
    });
    assert.equal(res.status, 201);
    const items = (await call(ctx.prasen, 'GET', `/projects/${res.body.project._id}/checklist`)).body.items;
    assert.equal(items.length, 16);
  });

  test('unassigned users cannot open a project, assigned users can', async () => {
    assert.equal((await call(ctx.uma, 'GET', `/projects/${ctx.siteA._id}`)).status, 403);
    const assign = await call(ctx.prasen, 'POST', `/projects/${ctx.siteA._id}/assign`, { userIds: [ctx.umaUser._id] });
    assert.equal(assign.status, 200);
    const res = await call(ctx.uma, 'GET', `/projects/${ctx.siteA._id}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.project.myRole, 'user');
    const list = (await call(ctx.uma, 'GET', '/projects')).body.projects;
    assert.deepEqual(list.map((p) => p.name), ['Site A']);
  });

  test('only organisation members can be added to a project', async () => {
    const res = await call(ctx.prasen, 'POST', `/projects/${ctx.siteA._id}/assign`, { userIds: [ctx.linaUser._id] });
    assert.equal(res.status, 400);
  });

  test('admin of one org is a plain user on a project in another org', async () => {
    const created = await call(ctx.lina, 'POST', '/projects', { name: 'Logic C', clientName: 'Gamma', organisation: ctx.B._id });
    assert.equal(created.status, 201);
    ctx.logicC = created.body.project;
    assert.equal((await call(ctx.prasen, 'GET', `/projects/${ctx.logicC._id}`)).status, 403);

    await call(ctx.lina, 'POST', `/projects/${ctx.logicC._id}/assign`, { userIds: [ctx.prasenUser._id] });
    const res = await call(ctx.prasen, 'GET', `/projects/${ctx.logicC._id}`);
    assert.equal(res.body.project.myRole, 'user');
    assert.equal((await call(ctx.prasen, 'POST', `/projects/${ctx.logicC._id}/assign`, { userIds: [ctx.prasenUser._id] })).status, 403);
    assert.equal((await call(ctx.prasen, 'DELETE', `/projects/${ctx.logicC._id}`)).status, 403);
    assert.equal((await call(ctx.prasen, 'PATCH', `/projects/${ctx.logicC._id}`, { organisation: ctx.A._id })).status, 403);
    // …but can still work in it as a member.
    const task = await call(ctx.prasen, 'POST', `/projects/${ctx.logicC._id}/tasks`, { title: 'Prasen does work' });
    assert.equal(task.status, 201);
  });

  test('project manager role gives project-admin rights without org admin', async () => {
    const res = await call(ctx.lina, 'PATCH', `/projects/${ctx.logicC._id}/assign/${ctx.prasenUser._id}`, { role: 'admin' });
    assert.equal(res.status, 200);
    const p = await call(ctx.prasen, 'GET', `/projects/${ctx.logicC._id}`);
    assert.equal(p.body.project.myRole, 'admin');
    assert.equal((await call(ctx.prasen, 'GET', `/projects/${ctx.logicC._id}/candidates`)).status, 200);
    // Still not an org admin: deleting the project stays forbidden.
    assert.equal((await call(ctx.prasen, 'DELETE', `/projects/${ctx.logicC._id}`)).status, 403);
    await call(ctx.lina, 'PATCH', `/projects/${ctx.logicC._id}/assign/${ctx.prasenUser._id}`, { role: 'user' });
  });

  test('org admin can join a project as a member (assignee / attendee)', async () => {
    await call(ctx.prasen, 'POST', `/projects/${ctx.siteA._id}/assign`, { userIds: [ctx.prasenUser._id] });
    const p = await call(ctx.prasen, 'GET', `/projects/${ctx.siteA._id}`);
    assert.ok(p.body.project.assignedUsers.some((u) => u._id === ctx.prasenUser._id));
  });

  test('project listing is scoped per organisation role', async () => {
    const list = (await call(ctx.prasen, 'GET', '/projects')).body.projects.map((p) => p.name).sort();
    assert.deepEqual(list, ['ERP A', 'Logic C', 'Site A']);
    const lina = (await call(ctx.lina, 'GET', '/projects')).body.projects.map((p) => p.name);
    assert.deepEqual(lina, ['Logic C']);
  });
});

describe('notes, calendar, meetings and todo', () => {
  test('project members manage project-level modules', async () => {
    const p = `/projects/${ctx.siteA._id}`;
    const note = await call(ctx.uma, 'POST', `${p}/notes`, { title: 'Kickoff', content: 'Agenda' });
    assert.equal(note.status, 201);
    assert.equal(note.body.note.createdBy.name, 'Uma');
    const edited = await call(ctx.prasen, 'PATCH', `${p}/notes/${note.body.note._id}`, { content: 'Updated' });
    assert.equal(edited.body.note.updatedBy.name, 'Prasen');
    ctx.projectNote = note.body.note;

    const ev = await call(ctx.uma, 'POST', `${p}/events`, {
      title: 'Design review',
      start: '2026-12-02T10:00:00Z',
      end: '2026-12-02T11:00:00Z',
      participants: [ctx.umaUser._id, ctx.prasenUser._id],
    });
    assert.equal(ev.status, 201, JSON.stringify(ev.body));
    const badEv = await call(ctx.uma, 'POST', `${p}/events`, {
      title: 'Bad',
      start: '2026-12-02T10:00:00Z',
      end: '2026-12-02T11:00:00Z',
      participants: [ctx.linaUser._id],
    });
    assert.equal(badEv.status, 400);

    const meeting = await call(ctx.uma, 'POST', `${p}/meetings`, {
      title: 'Sync',
      startTime: '2026-12-03T10:00:00Z',
      endTime: '2026-12-03T10:30:00Z',
      link: 'https://meet.example.com/abc',
      attendees: [ctx.prasenUser._id],
    });
    assert.equal(meeting.status, 201);

    const task = await call(ctx.uma, 'POST', `${p}/tasks`, {
      title: 'Wireframes',
      priority: 'High',
      assignee: ctx.umaUser._id,
      dueDate: '2026-12-10',
      subtasks: [{ title: 'Home' }, { title: 'Pricing' }],
    });
    assert.equal(task.status, 201, JSON.stringify(task.body));
    assert.equal(task.body.task.subtasks.length, 2);
    const done = await call(ctx.uma, 'PATCH', `${p}/tasks/${task.body.task._id}`, { status: 'Completed' });
    assert.ok(done.body.task.completedAt);
    const mine = await call(ctx.uma, 'GET', `${p}/tasks?mine=assigned`);
    assert.equal(mine.body.tasks.length, 1);
  });

  test('organisation workspace is separate from project data', async () => {
    const o = `/organisations/${ctx.A._id}`;
    const note = await call(ctx.prasen, 'POST', `${o}/notes`, { title: 'Org strategy' });
    assert.equal(note.status, 201);
    const notes = (await call(ctx.prasen, 'GET', `${o}/notes`)).body.notes.map((n) => n.title);
    assert.deepEqual(notes, ['Org strategy']);
    const projectNotes = (await call(ctx.prasen, 'GET', `/projects/${ctx.siteA._id}/notes`)).body.notes.map((n) => n.title);
    assert.deepEqual(projectNotes, ['Kickoff']);
    // A project note id can't be edited through the org route, and vice versa.
    assert.equal((await call(ctx.prasen, 'PATCH', `${o}/notes/${ctx.projectNote._id}`, { title: 'x' })).status, 404);
    assert.equal((await call(ctx.prasen, 'DELETE', `/projects/${ctx.siteA._id}/notes/${note.body.note._id}`)).status, 404);

    const task = await call(ctx.prasen, 'POST', `${o}/tasks`, { title: 'Hire designer', assignee: ctx.prasenUser._id });
    assert.equal(task.status, 201);
    // Org todos can only go to org admins.
    const bad = await call(ctx.prasen, 'POST', `${o}/tasks`, { title: 'x', assignee: ctx.umaUser._id });
    assert.equal(bad.status, 400);
    const meeting = await call(ctx.prasen, 'POST', `${o}/meetings`, {
      title: 'Board',
      startTime: '2026-12-04T09:00:00Z',
      endTime: '2026-12-04T10:00:00Z',
    });
    assert.equal(meeting.status, 201);
    const ev = await call(ctx.prasen, 'POST', `${o}/events`, {
      title: 'Offsite',
      start: '2026-12-05T00:00:00Z',
      end: '2026-12-05T23:59:00Z',
      allDay: true,
    });
    assert.equal(ev.status, 201);
    assert.equal((await call(ctx.prasen, 'DELETE', `${o}/events/${ev.body.event._id}`)).status, 200);
  });
});

describe('lead tracker', () => {
  test('admins create, update inline and track history', async () => {
    const o = `/organisations/${ctx.A._id}`;
    const created = await call(ctx.prasen, 'POST', `${o}/leads`, {
      name: 'Website revamp',
      companyName: 'Delta Ltd',
      email: 'buyer@delta.test',
      value: 12000,
      priority: 'High',
      owner: ctx.prasenUser._id,
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.lead.status, 'New');
    const id = created.body.lead._id;

    const moved = await call(ctx.prasen, 'PATCH', `${o}/leads/${id}`, { status: 'Contacted', nextFollowUp: '2026-12-08' });
    assert.equal(moved.body.lead.status, 'Contacted');
    await call(ctx.prasen, 'POST', `${o}/leads/${id}/notes`, { message: 'Called, wants a proposal' });

    const detail = await call(ctx.prasen, 'GET', `${o}/leads/${id}`);
    const types = detail.body.activity.map((a) => a.type);
    assert.ok(types.includes('created') && types.includes('status') && types.includes('note'));

    const filtered = await call(ctx.prasen, 'GET', `${o}/leads?status=Contacted&q=delta`);
    assert.equal(filtered.body.leads.length, 1);
    assert.equal((await call(ctx.prasen, 'PATCH', `${o}/leads/${id}`, { owner: ctx.umaUser._id })).status, 400);
    assert.equal((await call(ctx.prasen, 'PATCH', `${o}/leads/${id}`, { status: 'Bogus' })).status, 400);

    // Isolation: other organisation's admin and the org's users can't see it.
    assert.equal((await call(ctx.lina, 'GET', `${o}/leads/${id}`)).status, 404);
    assert.equal((await call(ctx.uma, 'GET', `${o}/leads`)).status, 403);
    assert.equal((await call(ctx.lina, 'GET', `/organisations/${ctx.B._id}/leads/${id}`)).status, 404);

    assert.equal((await call(ctx.prasen, 'DELETE', `${o}/leads/${id}`)).status, 200);
  });
});

describe('checklist permissions', () => {
  test('members tick items; only project admins edit the list', async () => {
    const p = `/projects/${ctx.siteA._id}/checklist`;
    const [first] = (await call(ctx.uma, 'GET', p)).body.items;
    const ticked = await call(ctx.uma, 'PATCH', `${p}/${first._id}`, { done: true });
    assert.equal(ticked.status, 200);
    assert.equal(ticked.body.item.completedBy.name, 'Uma');
    assert.ok(ticked.body.item.completedAt);
    assert.equal((await call(ctx.uma, 'PATCH', `${p}/${first._id}`, { title: 'Renamed' })).status, 403);
    assert.equal((await call(ctx.uma, 'DELETE', `${p}/${first._id}`)).status, 403);
    assert.equal((await call(ctx.uma, 'POST', p, { title: 'New' })).status, 403);
    assert.equal((await call(ctx.prasen, 'POST', p, { title: 'New' })).status, 201);
  });
});

describe('file uploads', () => {
  const form = (files) => {
    const fd = new FormData();
    files.forEach(([name, bytes, type]) => fd.append('files', new Blob([bytes], { type }), name));
    return fd;
  };
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
  const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0, 0, 0, 0, 0]);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypmp42'), Buffer.alloc(8)]);

  test('accepts many formats and keeps names, types and sizes', async () => {
    const res = await call(
      ctx.uma,
      'POST',
      `/projects/${ctx.siteA._id}/files`,
      form([
        ['Brief.pdf', pdf, 'application/pdf'],
        ['Specs.docx', zip, 'application/octet-stream'],
        ['Budget.xlsx', zip, 'application/octet-stream'],
        ['logo.png', png, 'image/png'],
        ['assets.zip', zip, 'application/zip'],
        ['demo.mp4', mp4, 'video/mp4'],
        ['notes.txt', Buffer.from('hello'), 'text/plain'],
        ['data.csv', Buffer.from('a,b\n1,2'), 'text/csv'],
        ['résumé.pdf', pdf, 'application/pdf'],
      ])
    );
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const byName = Object.fromEntries(res.body.files.map((f) => [f.originalName, f]));
    assert.equal(byName['Specs.docx'].mimeType, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    assert.equal(byName['demo.mp4'].extension, 'mp4');
    assert.ok(byName['résumé.pdf'], 'UTF-8 names survive');
    assert.equal(byName['Brief.pdf'].url, undefined, 'no storage URL is exposed');
    ctx.brief = byName['Brief.pdf'];
  });

  test('rejects executables and files whose content lies about the type', async () => {
    const exe = await call(ctx.uma, 'POST', `/projects/${ctx.siteA._id}/files`, form([['setup.exe', Buffer.from('MZ..'), 'application/octet-stream']]));
    assert.equal(exe.status, 400);
    const disguised = await call(ctx.uma, 'POST', `/projects/${ctx.siteA._id}/files`, form([['invoice.pdf', Buffer.from('MZ\x90\x00'), 'application/pdf']]));
    assert.equal(disguised.status, 400);
    const script = await call(ctx.uma, 'POST', `/projects/${ctx.siteA._id}/files`, form([['run.txt', Buffer.from('#!/bin/sh\nrm -rf /'), 'text/plain']]));
    assert.equal(script.status, 400);
    const fakePng = await call(ctx.uma, 'POST', `/projects/${ctx.siteA._id}/files`, form([['photo.png', Buffer.from('not an image'), 'image/png']]));
    assert.equal(fakePng.status, 400);
  });

  test('rejects oversized files', async () => {
    const big = Buffer.alloc(11 * 1024 * 1024, 0x41);
    const res = await call(ctx.uma, 'POST', `/projects/${ctx.siteA._id}/files`, form([['big.txt', big, 'text/plain']]));
    assert.equal(res.status, 400);
    assert.match(res.body.error.message, /too large/);
  });

  test('downloads require project access', async () => {
    const url = `/projects/${ctx.siteA._id}/files/${ctx.brief._id}/download`;
    const ok = await call(ctx.uma, 'GET', url);
    assert.equal(ok.status, 200);
    assert.ok(ok.body.equals(pdf));
    assert.match(ok.headers.get('content-disposition'), /attachment/);
    assert.match(ok.headers.get('content-security-policy'), /sandbox/);
    const inline = await call(ctx.uma, 'GET', `${url}?inline=1`);
    assert.match(inline.headers.get('content-disposition'), /inline/);
    assert.equal((await call(ctx.lina, 'GET', url)).status, 403);
    assert.equal((await call(null, 'GET', url)).status, 401);
    // A file id from this project can't be fetched through another project.
    assert.equal((await call(ctx.prasen, 'GET', `/projects/${ctx.logicC._id}/files/${ctx.brief._id}/download`)).status, 404);
  });

  test('members delete files', async () => {
    assert.equal((await call(ctx.uma, 'DELETE', `/projects/${ctx.siteA._id}/files/${ctx.brief._id}`)).status, 200);
    assert.equal((await call(ctx.uma, 'GET', `/projects/${ctx.siteA._id}/files/${ctx.brief._id}/download`)).status, 404);
  });
});

describe('invitations', () => {
  test('new user: invite, preview, register, token cannot be reused', async () => {
    const res = await call(ctx.prasen, 'POST', `/organisations/${ctx.A._id}/invitations`, {
      email: 'newbie@overload.test',
      role: 'user',
      projectIds: [ctx.siteA._id],
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.emailSent, false); // no provider in tests → link returned for manual sharing
    const token = res.body.acceptUrl.split('/invite/')[1];
    assert.ok(token.length >= 40);

    const dup = await call(ctx.prasen, 'POST', `/organisations/${ctx.A._id}/invitations`, { email: 'newbie@overload.test' });
    assert.equal(dup.status, 409);

    const preview = await call(null, 'GET', `/invitations/${token}`);
    assert.equal(preview.status, 200);
    assert.equal(preview.body.invitation.organisation.name, "Rubik's Work");
    assert.equal(preview.body.invitation.accountExists, false);

    const reg = await call(null, 'POST', `/invitations/${token}/register`, { name: 'Newbie', password: PASS });
    assert.equal(reg.status, 201, JSON.stringify(reg.body));
    assert.equal(reg.body.user.email, 'newbie@overload.test');
    const projects = (await call(reg.body.token, 'GET', '/projects')).body.projects.map((p) => p.name);
    assert.deepEqual(projects, ['Site A']);

    assert.equal((await call(null, 'POST', `/invitations/${token}/register`, { name: 'Again', password: PASS })).status, 409);
    assert.equal((await call(null, 'GET', `/invitations/${token}`)).status, 409);

    // The raw token is never stored.
    const stored = await mongoose.connection.db.collection('invitations').findOne({ email: 'newbie@overload.test' });
    assert.notEqual(stored.tokenHash, token);
  });

  test('existing user: must accept as the invited email; role applies only in that org', async () => {
    const res = await call(ctx.lina, 'POST', `/organisations/${ctx.B._id}/invitations`, { email: 'uma@overload.test', role: 'admin' });
    assert.equal(res.status, 201);
    const token = res.body.acceptUrl.split('/invite/')[1];
    assert.equal((await call(null, 'GET', `/invitations/${token}`)).body.invitation.accountExists, true);

    assert.equal((await call(ctx.prasen, 'POST', `/invitations/${token}/accept`)).status, 403);
    assert.equal((await call(null, 'POST', `/invitations/${token}/register`, { name: 'Imposter', password: PASS })).status, 409);
    const ok = await call(ctx.uma, 'POST', `/invitations/${token}/accept`);
    assert.equal(ok.status, 200, JSON.stringify(ok.body));

    const roles = Object.fromEntries((await call(ctx.uma, 'GET', '/organisations')).body.organisations.map((o) => [o.slug, o.myRole]));
    assert.deepEqual(roles, { 'rubiks-work': 'user', 'logica-work': 'admin' });
    assert.equal((await call(ctx.uma, 'GET', `/organisations/${ctx.A._id}/notes`)).status, 403);
    assert.equal((await call(ctx.uma, 'GET', `/organisations/${ctx.B._id}/notes`)).status, 200);
  });

  test('already-member, revoked, expired and invalid tokens are refused', async () => {
    const member = await call(ctx.prasen, 'POST', `/organisations/${ctx.A._id}/invitations`, { email: 'uma@overload.test' });
    assert.equal(member.status, 409);

    const inv = await call(ctx.prasen, 'POST', `/organisations/${ctx.A._id}/invitations`, { email: 'later@overload.test' });
    const token = inv.body.acceptUrl.split('/invite/')[1];
    const resent = await call(ctx.prasen, 'POST', `/organisations/${ctx.A._id}/invitations/${inv.body.invitation._id}/resend`);
    assert.equal(resent.status, 200);
    const newToken = resent.body.acceptUrl.split('/invite/')[1];
    assert.equal((await call(null, 'GET', `/invitations/${token}`)).status, 404, 'old link stops working after resend');

    assert.equal((await call(ctx.prasen, 'DELETE', `/organisations/${ctx.A._id}/invitations/${inv.body.invitation._id}`)).status, 200);
    assert.equal((await call(null, 'GET', `/invitations/${newToken}`)).status, 410);

    const inv2 = await call(ctx.prasen, 'POST', `/organisations/${ctx.A._id}/invitations`, { email: 'expired@overload.test' });
    const token2 = inv2.body.acceptUrl.split('/invite/')[1];
    await mongoose.connection.db
      .collection('invitations')
      .updateOne({ email: 'expired@overload.test' }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    assert.equal((await call(null, 'GET', `/invitations/${token2}`)).status, 410);
    assert.equal((await call(null, 'POST', `/invitations/${token2}/register`, { name: 'Late', password: PASS })).status, 410);
    const list = (await call(ctx.prasen, 'GET', `/organisations/${ctx.A._id}/invitations`)).body.invitations;
    assert.equal(list.find((i) => i.email === 'expired@overload.test').effectiveStatus, 'expired');

    assert.equal((await call(null, 'GET', '/invitations/not-a-real-token-at-all-123456')).status, 404);
    // Users of another org can't manage this org's invitations.
    assert.equal((await call(ctx.lina, 'GET', `/organisations/${ctx.A._id}/invitations`)).status, 404);
  });
});

describe('Team & access is scoped to administered organisations', () => {
  test('listing only shows people and memberships in my admin orgs', async () => {
    const users = (await call(ctx.prasen, 'GET', '/users')).body.users;
    const emails = users.map((u) => u.email).sort();
    assert.ok(!emails.includes('lina@overload.test'), 'Lina is only in an org Prasen does not administer');
    const owner = users.find((u) => u.email === 'owner@overload.test');
    assert.deepEqual(owner.memberships.map((m) => m.organisation.slug), ['rubiks-work']);
    assert.equal(owner.manageable, false);
  });

  test('cannot take over an account that belongs to other organisations', async () => {
    const res = await call(ctx.prasen, 'PATCH', `/users/${ctx.umaUser._id}`, { password: 'Hijacked123!' });
    assert.equal(res.status, 403); // Uma is now also in Logica Work
    const ownerId = (await call(ctx.owner, 'GET', '/auth/me')).body.user._id;
    assert.equal((await call(ctx.prasen, 'PATCH', `/users/${ownerId}`, { password: 'Hijacked123!' })).status, 403);
    assert.equal((await call(ctx.prasen, 'PATCH', `/users/${ctx.linaUser._id}`, { name: 'Nope' })).status, 404);
  });

  test('cannot grant roles in organisations I do not administer', async () => {
    const res = await call(ctx.prasen, 'PATCH', `/users/${ctx.umaUser._id}`, {
      memberships: [
        { organisation: ctx.A._id, role: 'user' },
        { organisation: ctx.C._id, role: 'admin' },
      ],
    });
    assert.equal(res.status, 403);
  });

  test('cannot remove my own admin role; orgs keep at least one admin', async () => {
    const self = await call(ctx.prasen, 'PATCH', `/users/${ctx.prasenUser._id}`, {
      memberships: [{ organisation: ctx.A._id, role: 'user' }],
    });
    assert.equal(self.status, 400);
    const last = await call(ctx.uma, 'PATCH', `/users/${ctx.linaUser._id}`, { memberships: [] });
    assert.equal(last.status, 200, 'Uma is now a second admin of B, so Lina can be removed');
    const lastAdmin = await call(ctx.owner, 'PATCH', `/users/${ctx.umaUser._id}`, {
      memberships: [
        { organisation: ctx.A._id, role: 'user' },
        { organisation: ctx.B._id, role: 'user' },
      ],
    });
    assert.equal(lastAdmin.status, 200, 'owner is still admin of B');
  });

  test('deleting removes the person from my orgs, and the account when nothing is left', async () => {
    const res = await call(ctx.owner, 'DELETE', `/users/${ctx.umaUser._id}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.deleted, true);
    assert.equal((await call(ctx.uma, 'GET', '/auth/me')).status, 401);
  });
});
