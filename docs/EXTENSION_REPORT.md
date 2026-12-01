# Overload extension — implementation report (30 Nov 2026)

Scope: CRM import/export, bulk delete and lead → project conversion, organisation Files, project chat with
@mentions and notifications, invitation email through GoDaddy Titan via a Netlify Function, Render
wake-up handling, and the Projects / workspace / sidebar UI clean-up. Built on the existing codebase;
nothing was rebuilt, renamed or removed.

## 1. Repository audit (before changes)

- **Backend** (`backend/`): Express 4 + Mongoose 8, zod validation, JWT auth. Permissions come from the
  `memberships` collection on every request (`verifyToken`, `requireOrgAdmin`, `requireOrgScope`,
  `requireProjectAccess`, `requireProjectAdmin`). A shared `req.scope` lets one set of controllers serve
  project and organisation data (notes, calendar, meetings, todo). 30 end-to-end tests, all passing.
- **Frontend** (`frontend/`): React 18 + Vite, TanStack Query, Radix/shadcn-style UI, per-organisation
  accent colours from `organisation.theme`.
- **Already present**: lead tracker (pipeline + table, history), project files (Cloudinary, content
  sniffing), invitations (hashed single-use tokens, 7-day expiry, Resend/SMTP sent from Render),
  `/health`, a "Waking up the server" banner.
- **Not present**: any real-time layer, any notification system, organisation-level files, Netlify
  Functions, lead import/export/bulk/conversion.
- **Hosting**: `netlify.toml` (base `frontend`), `render.yaml` (free plan, `healthCheckPath: /health`,
  `autoDeploy: true` from `main`).

## 2–12. What was built

| Area | Summary |
| --- | --- |
| Lead import | Actions → Import. .xlsx/.xls/.csv parsed in the browser (SheetJS 0.20.3, lazy-loaded), columns auto-mapped and editable, then **validated on the server** row by row (required name, email format, dates incl. Excel serials and DD/MM/YYYY, numbers incl. “₹1,25,000”, status/priority, owner must be an admin of the organisation, length limits) with duplicates against existing leads and within the file. Dry-run preview → confirm → summary (total / imported / failed / duplicates) → downloadable .xlsx error report. Max 2000 rows. Audit-logged. |
| Lead export | Current (filtered/searched) view, selected leads, or all leads → formatted .xlsx (header filter, widths, real date/number cells). New follow-up filter (overdue, today, 7 days, none, specific date). Data comes from the organisation-scoped API only. |
| Bulk delete | Row checkboxes, select-all (with indeterminate state), selection toolbar, confirmation dialog. API validates **every** id against the organisation and deletes nothing if any doesn't match. Lead history removed with the leads (the app has no soft delete). Table, pipeline and stats refresh from the same cache. Audit-logged. |
| Convert to project | Lead dialog button + table row menu. Reuses the existing Create Project dialog and `POST /projects` (prefilled name, client, contact, email, phone, category, description; checklist type pre-selected from “interested service”). Lead → Won, linked to the project, conversion history kept. Second conversion shows the existing project and requires an explicit checkbox; a race between two admins is caught atomically. |
| Organisation Files | New Files tab in the workspace (and sidebar). Same controller, storage provider, content checks and UI as project files (`FilesPanel`), scoped by `{ organisation, project: null }`; org admins only. Search added to both. |
| Project chat | Chat tab per project. Socket.IO on the existing Render service (JWT on connect, membership checked on `chat:join` **and** on every broadcast; removed members are dropped from the room). Messages are written through REST (validation, 60/min rate limit, idempotent `clientId`). History pages, typing indicator, unread badge, retry for failed sends, reconnect with backoff and 10 s polling fallback. |
| @mentions & notifications | `@` autocomplete limited to people who can read the chat; mentions stored as user ids and validated server-side. New `notifications` collection + top-bar bell (live), mark read / all read, per-user preferences (mentions on, every message off). No email per message. |
| UI | Projects page: duplicate organisation cards removed; the organisation selected in the sidebar is the page heading (icon, role, tagline), with stats (projects, open tasks, team members, completion) and actions. Sidebar: accent bar + tinted active org, role and project count per org, expand/collapse, Files sub-item. Workspace: org name as heading, tabs Notes · Calendar · Meetings · Todo · Files · Lead Tracker. Lead tracker: Actions dropdown, wrapping filters, stat cards. Tabs keep the active tab visible on narrow screens. |

## 13–15. Invitation email: Netlify Function + GoDaddy Titan

- `frontend/netlify/functions/send-invitation.mjs` (logic in `frontend/netlify/lib/invitation-mailer.mjs`).
- The Render API stays the source of truth (invitations, token hashes, expiry, acceptance, memberships).
  It sends the function a **structured** payload signed with HMAC-SHA256 (`X-Overload-Timestamp`,
  `X-Overload-Signature`, ±5 min). The function renders the fixed template itself and only links to
  `<site>/invite/<token>`, so it can't be abused to send arbitrary mail. Credentials live only in Netlify
  Function environment variables; responses and logs contain error codes only.
- Delivery is “sent” only when the SMTP server accepted the recipient. Failures leave the invitation
  pending and resendable (status **Delivery failed**); nothing is activated until the invitee accepts.
- **SMTP connectivity results**
  - From this development Mac to `smtpout.secureserver.net:465`: DNS ✓ (32 ms), TCP ✓ (167 ms),
    TLS 1.3 with a valid certificate for `smtpout.secureserver.net` ✓. SMTP AUTH not attempted (no
    mailbox password was provided).
  - **From Netlify: not yet verified.** The function has a signed, opt-in diagnostics mode
    (DNS → TCP → TLS → AUTH → test email) and `npm run verify:email` calls it. Production email stays
    off until you run it and every step passes (README → “Invitation emails”).
  - End-to-end path (API → signed request → function → SMTP transport) is covered by automated tests
    with a stub SMTP transport, including refusal of unsigned, stale, tampered and off-site requests.

## 16. New environment variables

| Where | Variable | Notes |
| --- | --- | --- |
| Render | `EMAIL_PROVIDER` | `netlify` once verified (empty = automatic) |
| Render | `INVITATION_SERVICE_URL` | `https://<site>.netlify.app/.netlify/functions/send-invitation` |
| Render + Netlify | `INVITATION_SERVICE_SECRET` | same random value on both (≥ 32 chars) |
| Render | `INVITE_EXPIRY_HOURS` | default 48 (replaces `INVITE_EXPIRY_DAYS`, no longer read) |
| Netlify (Functions scope) | `TITAN_SMTP_HOST`, `TITAN_SMTP_PORT`, `TITAN_SMTP_SECURE`, `TITAN_SMTP_USER`, `TITAN_SMTP_PASSWORD`, `MAIL_FROM` | Titan mailbox settings |
| Netlify (optional) | `INVITATION_ALLOWED_ORIGINS`, `INVITATION_DIAGNOSTICS_ENABLED`, `INVITATION_DIAGNOSTIC_RECIPIENTS` | origins default to the site URL; diagnostics only while testing |

## 17. Render cold-start findings

- Cause: the free instance spins down after ~15 minutes without traffic; the first request waits for
  Render to start it. The app itself is ready ~1.05 s after process start locally (Mongo connect +
  idempotent seed/migrations), so the delay is platform spin-up.
- `/health` already existed and is lightweight (no config or secrets) — kept as is.
- Frontend: “Connecting to Overload services…” banner with timer; health probe with bounded
  exponential backoff + jitter (5 tries, 25 s each) and a manual **Retry**; automatic retries only for
  GET/HEAD (3 tries); POST/PATCH/DELETE never auto-retried so forms keep their data.
- Bug found and fixed: a failed `/auth/me` during an outage **logged people out**. Now only a 401 ends
  the session; otherwise the app waits and restores the session when the API answers.
- API now closes WebSockets first on shutdown, so clients reconnect immediately after a deploy.
- Recommendation: an always-on paid Render instance for production (manual change, not made).

## 18. Testing

- **Backend**: 40/40 end-to-end tests pass (30 existing + 10 new) — import validation and duplicates,
  bulk delete isolation, conversion + duplicate guard, org/project file separation and permissions, chat
  over real WebSockets (join checks, mentions, notifications, pagination, idempotent retries, removal
  stops delivery), notification preferences, invitation delivery via the function (48 h expiry, project
  role, register-then-accept, single use, delivery failure + resend, signature/staleness/tampering/
  phishing-link refusal).
- **Frontend**: production build passes. Browser-tested locally (desktop + 375 px mobile): projects page
  and org switching (blue/yellow), sidebar, workspace tabs, import of real .xlsx, .xls and .csv files
  (values checked in MongoDB), table selection + cancel/confirm bulk delete, convert to project with
  checklist + duplicate guard, org file upload/search, two-user live chat with mentions, typing,
  notifications, server restart/reconnect, wake banner + Retry + session kept during outage, invitation
  create → register → explicit accept as project admin.
- **Not tested**: real email delivery and Netlify SMTP connectivity (needs your Netlify deploy and the
  mailbox password); behaviour on the live Render free instance; Safari/Firefox (Chromium only).

## 19. Known limitations

- Netlify → Titan SMTP must still be verified from Netlify; Netlify synchronous functions have a ~10 s
  limit, so a very slow SMTP handshake would fail (reported as `SMTP_CONNECTION_FAILED`, retryable).
- Chat uses one API instance; scaling to several Render instances would need a Socket.IO adapter (Redis).
- An open chat WebSocket may or may not count as activity for Render's free-tier idle timer.
- Lead deletion is permanent (the app had no soft delete); duplicate detection uses email or
  name + company only.
- The global API rate limit (600 requests / 15 min per IP) is unchanged; a large office behind one IP
  with heavy use could reach it.
- Existing pending invitations keep the expiry they were created with (7 days); new ones use 48 hours.

## 20–23. Git and deployment

- Commits are on the local branch `feature/overload-crm-chat-files-invitations` (see `git log`).
- **Not pushed.** The configured remote is `PrasenShinde/Overload`, while the brief names
  `PrasenShinde/Trident` as the push target; `main` auto-deploys to Netlify and Render.
- **Netlify / Render: not deployed** from this session. After merging: set the Netlify Function
  variables, run the SMTP verification, then set the Render variables.
