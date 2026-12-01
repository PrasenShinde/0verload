# Overload — Projects, organisations and leads

Overload (formerly Trident) runs projects, organisation workspaces and sales leads for **Rubik's Work**, **Logica Work** and **Neutrinowork**. Roles are **per organisation**: the same person can be an admin of one organisation, a plain member of another, and a project admin or a regular member on each project.

- **Organisation admins** see only the organisations they administer. There they create projects, manage people and invitations, and use the organisation workspace (notes, calendar, meetings, todo) and the **lead tracker**.
- **Members** see only the projects they're on, and work in them: details, todo (Kanban + list), checklist, notes, calendar, meetings and files.
- Every permission is enforced by the API from the database (`verifyToken`, `requireOrgAdmin`, `requireOrgScope`, `requireProjectAccess`, `requireProjectAdmin`) — hiding a button is never the only check.

```
/
├── backend/    Node + Express REST API + Socket.IO (chat), MongoDB (Mongoose), Cloudinary for files
├── frontend/   React (Vite), Tailwind + shadcn-style Radix UI, TanStack Query
│   └── netlify/functions/send-invitation.mjs   invitation emails via GoDaddy Titan SMTP
└── render.yaml Render Blueprint for the API
```

The GitHub repository and internal identifiers (Render service `trident-pm-api`, database names, env vars) keep their original names; only the product shown to people is renamed.

---

## Tech stack

| Layer | Choices |
| --- | --- |
| Frontend | React 18 + Vite, React Router 6, Axios, TanStack Query 5 |
| UI | Tailwind CSS, shadcn-style components on Radix UI, lucide-react, framer-motion |
| Features | @dnd-kit (task + lead boards), react-big-calendar (calendar, meetings), react-hook-form + zod, react-hot-toast |
| Backend | Node 18+, Express 4, Mongoose 8, zod validation |
| Auth | JWT bearer tokens, bcrypt (bcryptjs, 12 rounds), per-organisation memberships |
| Security | helmet, CORS allow-list (`CLIENT_URL`), express-rate-limit (global, login, invitation links) |
| Files | multer (memory) → Cloudinary `raw` + `authenticated`. Any type except executables/scripts, content-sniffed, 10 MB default |
| Email | Invitations: signed request from the API → Netlify Function → GoDaddy Titan SMTP (`sale@rubikswork.com`). Render free blocks SMTP, so the API never talks SMTP in production. Resend / direct SMTP remain as optional fallbacks |
| Real-time | Socket.IO on the same Render service (project chat, notifications); JWT-authenticated, polling fallback in the UI |
| Spreadsheets | SheetJS (`xlsx` 0.20.3 from the official SheetJS CDN — the npm `xlsx` package is unmaintained), loaded on demand |
| Hosting | Frontend on Netlify, API on Render, DB on MongoDB Atlas |

### Design

Each organisation has its own brand colour, stored on the organisation (`organisation.theme`) — **blue** for Rubik's Work, **yellow** for Logica Work, violet for Neutrinowork. While you work inside an organisation the whole interface re-tints to it (buttons, focus rings, active tabs, badges, calendar). Light colours such as yellow get dark text on top and a darker "ink" shade for coloured text, so contrast stays readable in light and dark mode. Typography is Bricolage Grotesque for headings and Geist for text.

---

## Features

| Area | What it does |
| --- | --- |
| **Organisation access** | `/organisations` lists only the caller's organisations, each with `myRole`. Other organisations return 404 by URL or API. Admin rights never carry across organisations. |
| **Project roles** | Project members are `user` or project `admin` (manager). Org admins act as project admins on every project in their org; anyone (including an org admin) can be added as a regular member so they can be assigned work. |
| **Notes · Calendar · Meetings · Todo** | Available in every project (all members) and in each organisation workspace (org admins only). Same collections, separated by scope: project records have `project`, org records have `organisation` and `project: null`. |
| **Todo** | Kanban + list, priority, due date, assignee, subtasks, completed-at, "assigned to me" / "created by me" filters. |
| **Calendar** | Month / week / day / agenda. Events with participants, plus meetings and todo due dates overlaid. |
| **Meetings** | Schedule, edit, cancel; attendees from authorised members; links with a Join button; upcoming and previous lists. |
| **Project checklists** | Pick a project type (Website, ERP…) when creating a project; its template loads for review/editing; items are saved per project and track who completed them and when. New types = new template entry. |
| **Lead tracker** | Per organisation, admins only. Pipeline (drag between New → Contacted → Meeting Scheduled → Proposal Sent → Negotiation → Won/Lost) and table view with inline status, owner, priority, value and follow-up editing. Search, filters (status, owner, priority, follow-up date), sorting, history and notes per lead. |
| **Lead import / export** | **Actions → Import from Excel / CSV** (.xlsx, .xls, .csv, ≤ 2000 rows): column mapping (auto-detected), server-side validation of every row (required name, email, dates, numbers, status, priority, owner must be an org admin), duplicate detection (same email, or same name + company, in the tracker or earlier in the file), preview, confirm, summary and downloadable error report. **Export**: current (filtered/searched) view, selected leads, or all leads to a formatted .xlsx. |
| **Bulk delete** | Checkbox per row + select all in the table view, selection toolbar, confirmation. The API checks every id belongs to the organisation and deletes nothing if one doesn't. |
| **Convert to project** | From the lead dialog or a row's menu. Opens the normal Create Project dialog prefilled from the lead (name, client, contact, email, phone, category, description) with the matching checklist type preselected. The project is created by `POST /projects` with `leadId`; the lead is marked **Won**, linked to the project and the conversion is logged. A second conversion needs explicit confirmation. |
| **Project chat** | A group chat per project (Chat tab): live delivery over WebSockets, history with “load earlier”, @mentions limited to project members (structured, notified), typing indicator, unread badge, retry for failed sends, reconnect + polling fallback. |
| **Notifications** | Bell in the top bar: @mentions (and, if someone opts in, every chat message). Preferences per person. No email per chat message. |
| **Files** | Documents, spreadsheets, slides, images, video, audio, archives. Executables and scripts are refused by extension *and* content; known formats must match their magic bytes. Downloads and previews go through an access-checked endpoint. Available in projects (members) **and** in each organisation workspace (org admins) — the two sets are stored separately and never mix. |
| **Invitations** | Admins invite by email to an organisation (+ optional projects, with a project role). Token links (hashed in the DB, single-use, **48-hour** expiry). New people create an account (the emailed link verifies their address) and then accept explicitly; existing accounts log in as the invited address and accept. Statuses: pending, accepted, expired, revoked, delivery failed. Resend / revoke / details from Team & access. Rate-limited and audit-logged. |

---

## Local setup

**Prerequisites:** Node 18+ (20 recommended), MongoDB (Atlas or local), and optionally a Cloudinary account (uploads) and a Resend account (emails).

### 1. Backend

```bash
cd backend
cp .env.example .env        # then fill in the values (see table below)
npm install
npm run seed                # organisations, migrations, checklist templates, default admin
npm run dev                 # http://localhost:5000  (nodemon)
```

For local uploads without Cloudinary set `FILE_STORAGE=local` (files go to `backend/uploads/`, git-ignored).
`npm run seed:demo` (development only) adds three demo accounts that cover the role combinations — see `backend/utils/seedDemo.js`.

Check it's up: `curl http://localhost:5000/health` → `{"status":"ok","db":"connected",...}`

> macOS: port 5000 is often taken by AirPlay Receiver. Use `PORT=5050` and point `VITE_API_URL` at it.

### 2. Frontend

```bash
cd frontend
cp .env.example .env        # VITE_API_URL=http://localhost:5000
npm install
npm run dev                 # http://localhost:5173
```

Log in with `ADMIN_EMAIL` / `ADMIN_PASSWORD` from the backend `.env`.

### Seeding and migrations

`npm run seed` (in `backend/`) is idempotent:

- Upserts the organisations (by slug) and sets their brand theme if none is stored.
- Runs pending data migrations (see below).
- Inserts missing checklist templates (`utils/checklistTemplates.js`).
- Creates the default admin from `ADMIN_EMAIL` / `ADMIN_PASSWORD` (admin of every organisation) if missing. `npm run seed -- --reset-admin` resets its password and restores its admin access.

The server runs the same steps on every start. `npm run migrate` runs only the migrations.

### Tests

```bash
cd backend
npm test          # 40 end-to-end API tests (incl. chat over WebSockets and the Netlify mail function) against a throwaway `overload_test` database (local MongoDB)
```

---

## Environment variables

### Backend (`backend/.env`)

| Variable | Required | Example | Notes |
| --- | --- | --- | --- |
| `PORT` | no | `5000` | Render sets this automatically |
| `NODE_ENV` | no | `production` | Hides internal error details in production |
| `MONGO_URI` | **yes** | `mongodb+srv://user:pass@cluster.mongodb.net/pm` | MongoDB connection string |
| `JWT_SECRET` | **yes** | 64+ random chars | `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `JWT_EXPIRES_IN` | no | `7d` | Token lifetime |
| `CLIENT_URL` | **yes in prod** | `https://your-site.netlify.app` | CORS allow-list. Comma-separate several origins. No trailing slash |
| `CLOUDINARY_CLOUD_NAME` / `_API_KEY` / `_API_SECRET` | for uploads | | From the Cloudinary dashboard |
| `FILE_STORAGE` | no | `cloudinary` | `local` = development only (Render's disk is wiped on deploy) |
| `UPLOAD_MAX_MB` | no | `10` | Max size per file (1–100). Cloudinary free plan: 10 MB for raw files |
| `APP_URL` | **yes in prod** | `https://your-site.netlify.app` | Frontend URL used in invitation links. Defaults to the first `CLIENT_URL` |
| `INVITE_EXPIRY_HOURS` | no | `48` | Invitation lifetime in hours (1–720). Replaces `INVITE_EXPIRY_DAYS`, which is no longer read |
| `EMAIL_PROVIDER` | no | `netlify` | `netlify`, `resend`, `smtp` or `none`. Empty = automatic (netlify → resend → smtp → none) |
| `INVITATION_SERVICE_URL` | for email | `https://<site>.netlify.app/.netlify/functions/send-invitation` | The Netlify invitation function |
| `INVITATION_SERVICE_SECRET` | for email | 48+ random chars | Shared with the Netlify function; signs every request (HMAC-SHA256). Same value on both sides |
| `INVITATION_SERVICE_TIMEOUT_MS` | no | `20000` | How long the API waits for the function |
| `EMAIL_FROM` / `RESEND_API_KEY` / `SMTP_*` | optional fallback | | Only used if you pick `resend` / `smtp`. Render's free tier blocks SMTP ports, so don't use `smtp` there |
| `ADMIN_NAME` / `ADMIN_EMAIL` / `ADMIN_PASSWORD` | for seeding | | Default admin (admin of every organisation) |

Without Cloudinary the app still runs; uploads return a clear `503`. Without an email provider, invitations still work: the admin sees the link and shares it by hand.

### Frontend (`frontend/.env`)

| Variable | Required | Example | Notes |
| --- | --- | --- | --- |
| `VITE_API_URL` | **yes** | `https://trident-pm-api.onrender.com` | Backend base URL — no trailing slash, no `/api`. Local dev: `frontend/.env` (git-ignored). Production: `frontend/.env.production` (committed, public) |

### Netlify Function (`frontend/netlify/functions/send-invitation.mjs`)

Set these in **Netlify → Site configuration → Environment variables**, with scope **Functions** only (never as `VITE_*`, never in a committed file):

| Variable | Value |
| --- | --- |
| `INVITATION_SERVICE_SECRET` | the same random value as on Render |
| `TITAN_SMTP_HOST` | `smtpout.secureserver.net` |
| `TITAN_SMTP_PORT` | `465` |
| `TITAN_SMTP_SECURE` | `true` |
| `TITAN_SMTP_USER` | `sale@rubikswork.com` |
| `TITAN_SMTP_PASSWORD` | the mailbox password (mark as secret) |
| `MAIL_FROM` | `Overload <sale@rubikswork.com>` |
| `INVITATION_ALLOWED_ORIGINS` | optional; defaults to the site URL. Accept links must point to one of these origins |
| `INVITATION_DIAGNOSTICS_ENABLED` / `INVITATION_DIAGNOSTIC_RECIPIENTS` | only while verifying SMTP (see below), then remove |

The function only accepts POSTs signed by the API (HMAC-SHA256 over `timestamp.body`, ±5 minutes), renders the fixed invitation template itself and refuses links that don't point at the Overload site, so it can't be used to send arbitrary email even with a valid signature. It never returns or logs credentials.

---

## Deployment

Deploy the **backend first** (you need its URL for the frontend), then the frontend, then come back and set `CLIENT_URL` on the backend.

### 1. MongoDB Atlas

1. Create a free M0 cluster at <https://cloud.mongodb.com>.
2. **Database Access** → add a database user with a password.
3. **Network Access** → add `0.0.0.0/0` (Render's free tier has no static outbound IP).
4. **Connect → Drivers** → copy the connection string, put the password in it and add a database name, e.g. `.../trident?retryWrites=true&w=majority`. That's `MONGO_URI`.

### 2. Cloudinary

1. Sign up at <https://cloudinary.com>.
2. Dashboard → copy **Cloud name**, **API Key**, **API Secret**.

Files are stored as `raw` resources under `pm-app/projects/<projectId>/`. New uploads use Cloudinary's `authenticated` delivery type, so they can only be fetched through a signed URL the API builds after checking project access (files uploaded before Overload keep their original public URL). Cloudinary's free plan limits raw files to 10 MB — raise `UPLOAD_MAX_MB` only if your plan allows bigger files.

### 3. Backend on Render

**Option A — Blueprint (uses `render.yaml`)**

1. Push this repo to GitHub.
2. Render → **New → Blueprint** → pick the repo. Render reads `render.yaml`.
3. Fill in the prompted secrets: `MONGO_URI`, `CLIENT_URL` (use a placeholder like `http://localhost:5173` for now), `APP_URL` (your Netlify URL), `CLOUDINARY_*`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and for invitation emails `RESEND_API_KEY` + `EMAIL_FROM`. `JWT_SECRET` is generated for you.

**Option B — manual Web Service**

1. Render → **New → Web Service** → connect the repo.
2. Settings:
   - **Root Directory:** `backend`
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/health`
3. **Environment** → add every backend variable from the table above (`NODE_ENV=production`).

After the first deploy, open `https://<your-service>.onrender.com/health` — you should see `"db":"connected"`. The organisations and admin are seeded automatically on boot.

### 4. Frontend on Netlify

1. Check the backend URL in [`frontend/.env.production`](frontend/.env.production). It defaults to `https://trident-pm-api.onrender.com`; change it if Render gave your service a different URL, then commit and push.
2. Netlify → **Add new site → Import an existing project** → GitHub → pick the `Trident` repository and the branch to deploy (`main`).
3. Leave the build settings empty. The root [`netlify.toml`](netlify.toml) already sets base `frontend`, command `npm run build`, publish `dist` and Node 20.
4. Click **Deploy**. The SPA fallback (`netlify.toml` + `public/_redirects`) makes deep links like `/projects/123` work on refresh.

To point the site at another backend without a commit, set `VITE_API_URL` under **Site configuration → Environment variables** and redeploy. Netlify's value overrides `.env.production`. The URL is baked in at build time, so any change needs a new deploy.

### 5. Connect the two

On Render, set `CLIENT_URL` to your Netlify URL (e.g. `https://trident-pm.netlify.app`, no trailing slash) and redeploy. If you add a custom domain later, add it too: `CLIENT_URL=https://trident-pm.netlify.app,https://pm.yourcompany.com`.

### 6. Invitation emails (GoDaddy Titan via Netlify) — verify before enabling

1. Generate a secret: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.
2. Netlify: add the Function variables above **plus** `INVITATION_DIAGNOSTICS_ENABLED=true` and `INVITATION_DIAGNOSTIC_RECIPIENTS=<your test inbox>`. Redeploy.
3. From `backend/` run (locally, with the URL + secret in your shell, not in a file):
   ```bash
   INVITATION_SERVICE_URL=https://<site>.netlify.app/.netlify/functions/send-invitation INVITATION_SERVICE_SECRET=<secret> npm run verify:email -- --send-to <your test inbox>
   ```
   The report shows, **from inside Netlify**: DNS lookup, TCP connect to 465, TLS handshake, SMTP AUTH, and the mail server's response to a real test email. Check the email arrived from `Overload <sale@rubikswork.com>`.
4. Only if every step passed: on Render set `EMAIL_PROVIDER=netlify`, `INVITATION_SERVICE_URL`, `INVITATION_SERVICE_SECRET` and redeploy. Then remove the two diagnostics variables from Netlify and redeploy.

If a step fails, read the step's error code (`SMTP_AUTH_FAILED`, `SMTP_CONNECTION_FAILED`, …) rather than retrying blindly. Until this is set up, invitations still work: the admin gets the link to share by hand, and the invitation is marked **Not emailed**.

### Free-tier cold starts

Render's free instances sleep after ~15 minutes without traffic; the next request waits while Render starts the instance (typically 30–60 s). The API itself is ready about 1 s after the process starts (MongoDB connect + idempotent seed/migrations), so the delay is Render's spin-up, not the app.

- `GET /health` (and `/api/health`) is a constant-time response (`status`, `db`, `uptime`, `timestamp`) with no configuration or secrets.
- On load the frontend probes `/health` up to 5 times (25 s timeout each, exponential backoff with jitter) and shows **“Connecting to Overload services…”** with a timer. If the API still can't be reached it shows **Retry**.
- GET requests that fail with a network error, timeout or 502/503/504 are retried up to 3 times with backoff + jitter. POST/PATCH/DELETE are never retried automatically, so nothing is submitted twice and open forms keep their contents.
- A slow or unreachable API no longer logs you out: only a 401 ends the session; otherwise the app waits and restores the session when the API answers.
- On shutdown/redeploy the API closes WebSockets first, so chat clients reconnect to the new instance immediately.

**Recommended for production:** a paid, always-on Render instance (any paid instance type doesn't spin down). This is a manual change in Render (Service → Settings → Instance type) and isn't made automatically. Keep-alive pings are not used.

---

## Roles and permissions

Roles live in the `memberships` collection (one row per user × organisation: `role` = `admin` | `user`, `status` = `active` | `suspended`). Project membership is `Project.assignedUsers`; project admins are `Project.managers`. `User.role` / `User.organisations` are kept in sync for older clients but are **never** used for permission checks.

| Feature | Organisation admin | Organisation member | Project member |
| --- | --- | --- | --- |
| See the organisation | ✅ | ✅ | via membership |
| Manage the organisation (projects, people, invitations) | ✅ | ❌ | ❌ |
| Organisation notes / calendar / meetings / todo | ✅ | ❌ | ❌ |
| Organisation lead tracker | ✅ | ❌ | ❌ |
| Open projects | all in the org | only assigned | only assigned |
| Project notes / calendar / meetings / todo / files | ✅ | ✅ (assigned) | ✅ |
| Tick checklist items | ✅ | ✅ (assigned) | ✅ |
| Edit checklist items, manage project members | ✅ | project admins only | project admins only |
| Create / delete projects, move between orgs | ✅ (move needs admin of both) | ❌ | ❌ |

Rules worth knowing:

- An organisation you're not a member of returns **404** (not 403), so it can't be discovered.
- Only active members of an organisation can be added to its projects; everyone else is invited.
- Team & access only shows people in organisations you administer, and only those memberships. You can change someone's name, email or password (or delete the account) only if they belong to no organisation you don't manage — otherwise "Delete" just removes them from your organisations.
- You can't remove your own admin role, and every organisation keeps at least one admin.
- Org-level todo assignees, meeting attendees, event participants and lead owners must be admins of that organisation (others couldn't see the item).

---

## API reference

All endpoints are prefixed with `/api` and (except login and invitation links) need `Authorization: Bearer <token>`. Errors look like `{ "error": { "message": "...", "details": [{ "field", "message" }] } }`.

**Auth & organisations**

| Method | Path | Access | Notes |
| --- | --- | --- | --- |
| POST | `/auth/login` | public (20 / 15 min) | → `{ token, user }`; `user.memberships = [{ organisation, role }]` |
| GET | `/auth/me` | any | → `{ user }` with memberships |
| GET | `/organisations` | any | only your organisations, each with `myRole` and `theme` |
| GET | `/organisations/:orgId` | member | |
| GET | `/organisations/:orgId/members` | org admin | active members with `orgRole` |

**Organisation workspace** (org admin; same shapes as the project routes below)

`/organisations/:orgId/notes`, `/events`, `/meetings`, `/tasks` — `GET`, `POST`, `PATCH /:id`, `DELETE /:id`

**Lead tracker** (org admin)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/organisations/:orgId/leads?q=&status=&owner=&priority=` | |
| POST | `/organisations/:orgId/leads` | `{ name, companyName?, contactPerson?, email?, phone?, source?, interestedService?, owner?, status?, priority?, value?, expectedCloseDate?, nextFollowUp?, description? }` |
| GET | `/organisations/:orgId/leads/:leadId` | → `{ lead, activity }` |
| PATCH | `/organisations/:orgId/leads/:leadId` | any subset; status/owner/priority/value/dates are recorded in history |
| DELETE | `/organisations/:orgId/leads/:leadId` | |
| POST | `/organisations/:orgId/leads/:leadId/notes` | `{ message }` |

**Lead tracker additions** (org admin)

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/organisations/:orgId/leads/import` | `{ rows: [{ _row, name, companyName, … }], dryRun, includeDuplicates?, fileName? }` → `{ summary: { total, valid, failed, duplicates, imported }, results: [{ row, status, errors[], duplicate }] }`. Body limit 6 MB, ≤ 2000 rows |
| POST | `/organisations/:orgId/leads/bulk-delete` | `{ ids: [...] }` (1–1000). 404 and nothing deleted if any id isn't in this organisation |
| POST | `/projects` | now also accepts `leadId`, `allowDuplicateConversion`, `clientContact`, `clientEmail`, `clientPhone`, `category`. 409 `{ details: { code: 'LEAD_ALREADY_CONVERTED', existingProject } }` |

**Organisation files** (org admin): `GET / POST /organisations/:orgId/files`, `GET /organisations/:orgId/files/:fileId/download[?inline=1]`, `DELETE /organisations/:orgId/files/:fileId`. Same rules as project files; `?q=` searches by name (also on project files).

**Project chat** (project access)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/projects/:id/chat/messages?before=<messageId>&limit=30` | → `{ messages (oldest → newest), hasMore }` |
| POST | `/projects/:id/chat/messages` | `{ body, mentions?: [userId], clientId? }` (60/min per user). Mentions outside the project are dropped; `clientId` makes retries idempotent |
| GET | `/projects/:id/chat/members` | people who can read the chat (members + org admins) |
| POST | `/projects/:id/chat/read` | marks the chat read |

Socket.IO (`/socket.io`, `auth: { token }`): `chat:join` / `chat:leave` `{ projectId }` (access checked on join and on every broadcast), server events `chat:message`, `chat:typing`, `notification:new`.

**Notifications** (own only): `GET /notifications`, `PATCH /notifications/:id/read`, `POST /notifications/read-all`, `GET / PATCH /notifications/preferences` `{ chatMentions, chatMessages }`, `GET /notifications/chat-unread`.

**Invitations**

| Method | Path | Access | Notes |
| --- | --- | --- | --- |
| GET / POST | `/organisations/:orgId/invitations` | org admin (40 sends/hour) | `{ email, role, projectIds?, projectRole? }` → `{ invitation, emailSent, acceptUrl? }` (`acceptUrl` only when the email couldn't be sent). Each invitation has `effectiveStatus` (pending / accepted / expired / revoked / delivery_failed) and `deliveryStatus` |
| POST | `/organisations/:orgId/invitations/:id/resend` | org admin | new token + expiry; old link stops working |
| DELETE | `/organisations/:orgId/invitations/:id` | org admin | revoke |
| GET | `/invitations/:token` | public (rate-limited) | preview: organisation, role, inviter, expiry, `accountExists` |
| POST | `/invitations/:token/accept` | logged in as the invited email | |
| POST | `/invitations/:token/register` | public | `{ name, password, accept? }` → `{ token, user, accepted }`. `accept: false` only creates the (email-verified) account; the app then asks the person to accept explicitly |

**Users (Team & access)** — any org admin, scoped to organisations they administer

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/users` | each with `memberships`, `projects` (+`projectRole`), `manageable` |
| POST | `/users` | `{ name, email, password, memberships: [{ organisation, role }], projectIds? }` (legacy `role` + `organisations` still accepted) |
| PATCH | `/users/:id` | any of the above; memberships/projects only change inside your organisations |
| DELETE | `/users/:id` | removes from your organisations; deletes the account if none are left |

**Projects**

| Method | Path | Access | Notes |
| --- | --- | --- | --- |
| GET | `/projects?organisation=<id>` | any | org admins: all projects in their orgs; others: assigned. Each has `myRole`, `taskStats`, `checklistStats` |
| POST | `/projects` | org admin of `organisation` | `{ name, clientName, organisation, description?, assignedUserIds?, managerIds?, projectType?, checklist? }` |
| GET / PATCH | `/projects/:id` | project access | moving organisations needs admin of both |
| DELETE | `/projects/:id` | org admin | also deletes tasks, meetings, notes, events, checklist and files |
| GET | `/projects/:id/candidates` | project admin | active members of the project's organisation |
| POST | `/projects/:id/assign` | project admin | `{ userIds, role? }` |
| PATCH / DELETE | `/projects/:id/assign/:userId` | project admin | `{ role }` / remove |
| GET / POST | `/projects/:id/tasks` | project access | `{ title, description?, status?, priority?, assignee?, dueDate?, subtasks?, order? }`; `?mine=assigned|created` |
| PATCH / DELETE | `/projects/:id/tasks/:taskId` | project access | |
| GET / POST / PATCH / DELETE | `/projects/:id/notes[/:noteId]` | project access | `{ title, content?, pinned? }` |
| GET / POST / PATCH / DELETE | `/projects/:id/events[/:eventId]` | project access | `{ title, start, end, allDay?, participants?, description? }` |
| GET / POST / PATCH / DELETE | `/projects/:id/meetings[/:meetingId]` | project access | `{ title, startTime, endTime, link?, attendees?, description? }` |
| GET | `/projects/:id/checklist` | project access | |
| POST / DELETE | `/projects/:id/checklist[/:itemId]` | project admin | |
| PATCH | `/projects/:id/checklist/:itemId` | project access | `done` for everyone; `title`/`order` project admins only |
| GET / POST | `/projects/:id/files` | project access | `multipart/form-data`, field `files` (1–10 files) |
| GET | `/projects/:id/files/:fileId/download[?inline=1]` | project access | streams the file; inline only for safe preview types |
| DELETE | `/projects/:id/files/:fileId` | project access | |
| GET | `/checklist-templates` | any | |
| GET | `/health` | public | Render health check |

---

## Database changes

All changes are additive; no existing field was removed or renamed.

| Collection | Change |
| --- | --- |
| `memberships` (new) | `user`, `organisation`, `role`, `status`, `addedBy`; unique index on (`user`, `organisation`) |
| `organisations` | + `theme { primary, foreground, ink }` |
| `projects` | + `managers` (project admins), `projectType` |
| `tasks` | `project` now optional; + `organisation`, `priority`, `subtasks[]`, `completedAt`, `createdBy` (exactly one of `project` / `organisation`) |
| `meetings` | `project` now optional; + `organisation` |
| `notes`, `calendarevents` (new) | scoped to a project or an organisation; created/updated by |
| `checklisttemplates`, `checklistitems` (new) | reusable templates; per-project items with `done`, `completedBy`, `completedAt` |
| `leads`, `leadactivities` (new) | lead fields + pipeline order; history of creation, status moves, field changes and notes |
| `invitations` (new) | `email`, `organisation`, `role`, `projects`, `tokenHash` (SHA-256), `status`, `expiresAt`, accepted/revoked metadata |
| `projectfiles` | + `mimeType`, `extension`, `storage`, `deliveryType`; `url` only for legacy public files |
| `migrations` (new) | which data migrations have run |
| `leads` | + `project`, `convertedAt`, `convertedBy`, `conversions[]`; index (`organisation`, `email`) |
| `leadactivities` | + types `converted`, `imported` |
| `projects` | + `clientContact`, `clientEmail`, `clientPhone`, `category`, `lead` |
| `projectfiles` | `project` now optional; + `organisation` (exactly one of the two is set) |
| `invitations` | + `projectRole`, `deliveryStatus`, `deliveryProvider`, `deliveryError`, `lastDeliveryAttemptAt` |
| `users` | + `emailVerifiedAt`, `notificationPrefs { chatMentions, chatMessages }` |
| `chatmessages`, `chatreadstates`, `notifications`, `auditlogs` (new) | project chat, unread state, in-app notifications (auto-deleted after 90 days), audit trail of invitations, imports, bulk deletes and conversions |

**Migrations** (`backend/utils/migrations.js`, run on start and by `npm run migrate`, each once):

1. `2026-11-29-001-organisation-memberships` — old global admins become admins of **every** organisation (they could see all of them before, so nothing is lost); old users become members of their organisations and of the organisation of every project they were on.
2. `2026-11-29-002-task-scope-defaults` — default `priority`/`subtasks` on existing tasks, `organisation: null` on existing tasks and meetings, file type fields on existing files.

---

## How to test it

1. `npm run seed:demo` in `backend/` (development), then log in as `prasen@demo.test` — admin of Rubik's Work, member of Logica Work. Neutrinowork is not visible, and `/organisations/neutrinowork` is "not found".
2. Rubik's Work is blue, Logica Work yellow; switch between them and watch the interface re-tint. In Logica Work there's no Create button and the workspace says it's admins-only.
3. **Create project** → choose *Website Development* → review/edit the checklist → create. Tick items in the **Checklist** tab and see who completed them.
4. In the project try **Todo** (priority, subtasks), **Notes**, **Calendar** (events plus meetings and due dates), **Meetings** (upcoming / previous) and **Files** (PDF, DOCX, XLSX, images, ZIP, video; an `.exe` is refused).
5. **Workspace** and **Lead tracker** in the sidebar: add leads, drag them across the pipeline, switch to **Table** and change status / owner / priority / value / follow-up inline — the pipeline follows.
6. **Team & access → Invite by email**: without an email provider you get the link; open it in a private window, register, and you land in the organisation.
7. Log in as `uma@demo.test` (member): only assigned projects, no workspace, leads or Team & access; other projects' URLs say "You don't have access".

### Project structure

```
backend/
  config/        env.js, db.js, cloudinary.js
  models/        User, Organisation, Membership, Project, Task, Meeting, Note, CalendarEvent,
                 ChecklistTemplate, ChecklistItem, Lead, LeadActivity, Invitation, ProjectFile, Migration, scope.js
  middleware/    auth.js (verifyToken, requireOrgMember/Admin, requireOrgScope, requireProjectAccess/Admin),
                 validate.js, upload.js, error.js
  controllers/   auth, organisation, user, project, task, meeting, note, event, checklist, lead, invitation, file
  routes/        auth, organisation, user, project, scoped (shared project/org modules), invitation, checklist
  utils/         access.js (memberships), storage.js, fileTypes.js, email.js, migrations.js, seed.js,
                 seedDemo.js, checklistTemplates.js, schemas.js (zod), members.js, scoped.js, token.js, …
  tests/         api.test.js (node:test end-to-end)
  app.js         Express app (security, routes, errors)
  server.js      DB connect → seed → migrate → listen

frontend/src/
  api/           axios client and endpoint modules (scope.js = project / organisation scope helpers)
  components/    ui/, common/, layout/, projects/, project-detail/, tasks/, meetings/, workspace/ (notes, calendar),
                 leads/, users/
  context/       AuthContext (per-organisation roles), ThemeContext
  hooks/         TanStack Query hooks per resource, crud.js factory, useOrgAccent
  lib/           utils, constants (statuses, priorities, lead pipeline, organisation themes), calendar
  pages/         Login, AdminDashboard, AdminUsers, UserDashboard, ProjectDetail, OrganisationWorkspace,
                 AcceptInvite, NotFound
  routes/        ProtectedRoute / PublicOnlyRoute / HomeRedirect
```
