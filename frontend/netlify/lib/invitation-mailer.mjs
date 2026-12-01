/**
 * Overload invitation mailer — the logic behind netlify/functions/send-invitation.mjs.
 *
 * Only the Render backend may call it: every request carries an HMAC-SHA256 signature over
 * "<timestamp>.<raw body>" made with INVITATION_SERVICE_SECRET (shared by both sides), and the
 * timestamp must be within 5 minutes. The function renders the fixed invitation template itself
 * and only links to <allowed origin>/invite/<token>, so even a valid caller can't send arbitrary
 * content. SMTP credentials stay in Netlify Function environment variables and never appear in
 * responses or logs.
 */
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import tls from 'node:tls';

export const MAX_BODY_BYTES = 16 * 1024;
export const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;

const EMAIL_RX = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/;

/** Reads configuration from the environment. `env` defaults to process.env. */
export function readConfig(env = process.env) {
  const port = Number(env.TITAN_SMTP_PORT || 465);
  const origins = (env.INVITATION_ALLOWED_ORIGINS || env.URL || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return {
    secret: env.INVITATION_SERVICE_SECRET || '',
    smtp: {
      host: env.TITAN_SMTP_HOST || 'smtpout.secureserver.net',
      port,
      secure: (env.TITAN_SMTP_SECURE ?? (port === 465 ? 'true' : 'false')) === 'true',
      user: env.TITAN_SMTP_USER || '',
      pass: env.TITAN_SMTP_PASSWORD || '',
    },
    from: env.MAIL_FROM || (env.TITAN_SMTP_USER ? `Overload <${env.TITAN_SMTP_USER}>` : ''),
    allowedOrigins: origins,
    diagnosticsEnabled: env.INVITATION_DIAGNOSTICS_ENABLED === 'true',
    diagnosticRecipients: (env.INVITATION_DIAGNOSTIC_RECIPIENTS || '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  };
}

export function sign(body, secret, timestamp) {
  return `sha256=${crypto.createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')}`;
}

/** Constant-time signature check plus a freshness window. Returns null when valid, else a reason code. */
export function verifySignature({ body, timestamp, signature, secret, now = Date.now() }) {
  if (!secret || secret.length < 32) return 'SERVICE_NOT_CONFIGURED';
  if (!timestamp || !signature) return 'UNAUTHORIZED';
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(now - ts) > MAX_CLOCK_SKEW_MS) return 'UNAUTHORIZED';
  const expected = Buffer.from(sign(body, secret, timestamp));
  const given = Buffer.from(String(signature));
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return 'UNAUTHORIZED';
  return null;
}

const str = (v, max) => (typeof v === 'string' && v.length <= max ? v.trim() : null);

/** Validates an invitation payload. Returns { value } or { error }. */
export function validateInvitation(p, { allowedOrigins }) {
  if (!p || typeof p !== 'object') return { error: 'Invalid payload' };
  const to = str(p.to, 254)?.toLowerCase();
  if (!to || !EMAIL_RX.test(to)) return { error: 'Invalid recipient address' };
  const organisationName = str(p.organisationName, 120);
  if (!organisationName) return { error: 'Missing organisation name' };
  const inviterName = str(p.inviterName ?? '', 120);
  if (inviterName === null) return { error: 'Invalid inviter name' };
  if (!['admin', 'user'].includes(p.role)) return { error: 'Invalid role' };
  const projectRole = ['admin', 'user'].includes(p.projectRole) ? p.projectRole : 'user';
  const projectNames = Array.isArray(p.projectNames) ? p.projectNames : [];
  if (projectNames.length > 20 || projectNames.some((n) => !str(n, 120))) return { error: 'Invalid project names' };
  const acceptUrl = str(p.acceptUrl, 600);
  let url;
  try {
    url = new URL(acceptUrl);
  } catch {
    return { error: 'Invalid accept URL' };
  }
  const origin = url.origin;
  if (!allowedOrigins.length || !allowedOrigins.includes(origin)) return { error: 'Accept URL origin is not allowed' };
  if (!/^\/invite\/[A-Za-z0-9_-]{20,200}$/.test(url.pathname) || url.search || url.hash) return { error: 'Invalid accept URL path' };
  const expiresAt = new Date(p.expiresAt);
  if (Number.isNaN(expiresAt.getTime())) return { error: 'Invalid expiry' };
  const accentHsl = /^\d{1,3} \d{1,3}% \d{1,3}%$/.test(p.accentHsl || '') ? p.accentHsl : '';
  return {
    value: {
      to,
      organisationName,
      inviterName,
      role: p.role,
      projectRole,
      projectNames: projectNames.map((n) => n.trim()),
      acceptUrl: url.toString(),
      expiresAt,
      accentHsl,
      invitationId: str(p.invitationId ?? '', 64) || '',
    },
  };
}

const escapeHtml = (s = '') =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// Strip CR/LF so nothing can be smuggled into headers.
const oneLine = (s = '') => String(s).replace(/[\r\n]+/g, ' ');

export function renderInvitation(v) {
  const accent = v.accentHsl ? `hsl(${v.accentHsl.replace(/ /g, ', ')})` : '#2563eb';
  const expires = v.expiresAt.toUTCString().replace(' GMT', ' UTC');
  const roleLabel = v.role === 'admin' ? 'an admin' : 'a member';
  const inviter = v.inviterName || 'An admin';
  const projectsLine = v.projectNames.length
    ? `You'll also get access to ${v.projectNames.join(', ')}${v.projectRole === 'admin' ? ' as a project admin' : ''}.`
    : '';
  const subject = "You've been invited to join Overload";
  const text = [
    `You have been invited to join ${v.organisationName} on Overload.`,
    '',
    `${inviter} has invited you to collaborate with the ${v.organisationName} team as ${roleLabel}.`,
    ...(projectsLine ? [projectsLine] : []),
    '',
    'Click below to review and accept your invitation.',
    `Accept Invitation: ${v.acceptUrl}`,
    '',
    `This link expires on ${expires} and can be used once.`,
    "If you weren't expecting this invitation, you can ignore this email — nothing happens until you accept.",
  ].join('\n');
  const html = `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;background:#f4f5fa;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#151931">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:14px;border:1px solid #e3e6ef">
        <tr><td style="padding:28px 32px 0">
          <div style="font-size:20px;font-weight:800;letter-spacing:-0.02em">Overload</div>
        </td></tr>
        <tr><td style="padding:20px 32px 8px">
          <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3">You have been invited to join ${escapeHtml(v.organisationName)} on Overload.</h1>
          <p style="margin:0 0 10px;font-size:15px;line-height:1.6">${escapeHtml(inviter)} has invited you to collaborate with the <strong>${escapeHtml(v.organisationName)}</strong> team as ${roleLabel}.</p>
          ${projectsLine ? `<p style="margin:0 0 10px;font-size:15px;line-height:1.6">${escapeHtml(projectsLine)}</p>` : ''}
          <p style="margin:0 0 8px;font-size:15px;line-height:1.6">Click below to review and accept your invitation.</p>
        </td></tr>
        <tr><td style="padding:16px 32px 8px">
          <a href="${escapeHtml(v.acceptUrl)}" style="display:inline-block;background:${accent};color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:10px">Accept Invitation</a>
        </td></tr>
        <tr><td style="padding:12px 32px 28px;font-size:13px;line-height:1.6;color:#5d6380">
          Role: <strong>${v.role === 'admin' ? 'Admin' : 'Member'}</strong> · Expires ${escapeHtml(expires)}<br><br>
          If the button doesn't work, paste this link into your browser:<br>
          <a href="${escapeHtml(v.acceptUrl)}" style="color:#5d6380;word-break:break-all">${escapeHtml(v.acceptUrl)}</a><br><br>
          This link works once. If you weren't expecting this, you can ignore it — nothing happens until you accept.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
  return { subject: oneLine(subject), text, html };
}

/** Maps nodemailer / socket errors to stable codes without leaking server responses or credentials. */
export function smtpErrorCode(err) {
  const code = err?.code || '';
  if (code === 'EAUTH') return 'SMTP_AUTH_FAILED';
  if (code === 'EENVELOPE') return 'RECIPIENT_REJECTED';
  if (['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'ECONNREFUSED', 'ECONNRESET', 'EHOSTUNREACH'].includes(code)) return 'SMTP_CONNECTION_FAILED';
  if (code === 'EDNS' || code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'SMTP_DNS_FAILED';
  if (code === 'ETLS') return 'SMTP_TLS_FAILED';
  return 'SMTP_SEND_FAILED';
}

export function transportOptions(smtp) {
  return {
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: { user: smtp.user, pass: smtp.pass },
    // Netlify synchronous functions have a ~10 s budget.
    connectionTimeout: 7000,
    greetingTimeout: 7000,
    socketTimeout: 8000,
    tls: { minVersion: 'TLSv1.2', servername: smtp.host },
  };
}

const step = async (name, fn) => {
  const started = Date.now();
  try {
    const detail = await fn();
    return { step: name, ok: true, ms: Date.now() - started, ...(detail && { detail }) };
  } catch (err) {
    return { step: name, ok: false, ms: Date.now() - started, error: err?.code || err?.name || 'ERROR' };
  }
};

/** Connectivity checks run from inside Netlify: DNS → TCP → TLS → SMTP AUTH → (optional) test email. */
export async function runDiagnostics({ config, createTransport, sendTo }) {
  const { host, port } = config.smtp;
  const steps = [];
  steps.push(
    await step('dns', async () => {
      const addrs = await dns.lookup(host, { all: true });
      return { addresses: addrs.length };
    })
  );
  steps.push(
    await step('tcp', () =>
      new Promise((resolve, reject) => {
        const s = net.connect({ host, port, timeout: 5000 }, () => {
          s.destroy();
          resolve({ port });
        });
        s.on('timeout', () => {
          s.destroy();
          reject(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }));
        });
        s.on('error', reject);
      })
    )
  );
  if (config.smtp.secure) {
    steps.push(
      await step('tls', () =>
        new Promise((resolve, reject) => {
          const s = tls.connect({ host, port, servername: host, timeout: 5000, minVersion: 'TLSv1.2' }, () => {
            const cert = s.getPeerCertificate();
            const out = { protocol: s.getProtocol(), authorized: s.authorized, subject: cert?.subject?.CN || null, validTo: cert?.valid_to || null };
            s.end();
            if (!s.authorized) reject(Object.assign(new Error('untrusted certificate'), { code: 'ETLS' }));
            else resolve(out);
          });
          s.on('timeout', () => {
            s.destroy();
            reject(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }));
          });
          s.on('error', reject);
        })
      )
    );
  }
  const transport = createTransport(transportOptions(config.smtp));
  steps.push(
    await step('smtp_auth', async () => {
      if (!config.smtp.user || !config.smtp.pass) throw Object.assign(new Error('missing credentials'), { code: 'NOT_CONFIGURED' });
      await transport.verify();
      return { user: config.smtp.user };
    })
  );
  if (sendTo) {
    steps.push(
      await step('send_test_email', async () => {
        const info = await transport.sendMail({
          from: config.from,
          to: sendTo,
          subject: 'Overload SMTP connectivity test',
          text: `This is a test message from the Overload invitation service on Netlify (${new Date().toISOString()}).`,
        });
        return { accepted: info.accepted, rejected: info.rejected, response: String(info.response || '').slice(0, 80), messageId: info.messageId };
      })
    );
  }
  transport.close?.();
  return { ok: steps.every((s) => s.ok), from: config.from, host, port, secure: config.smtp.secure, steps };
}

const json = (status, data) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });

/** Builds the HTTP handler. `createTransport` is nodemailer's (injected so tests need no network). */
export function createHandler({ createTransport, env = process.env, log = console }) {
  return async function handler(req) {
    if (req.method !== 'POST') return json(405, { ok: false, error: { code: 'METHOD_NOT_ALLOWED' } });
    const config = readConfig(env);

    const length = Number(req.headers.get('content-length') || 0);
    if (length > MAX_BODY_BYTES) return json(413, { ok: false, error: { code: 'PAYLOAD_TOO_LARGE' } });
    const body = await req.text();
    if (Buffer.byteLength(body) > MAX_BODY_BYTES) return json(413, { ok: false, error: { code: 'PAYLOAD_TOO_LARGE' } });

    const authError = verifySignature({
      body,
      timestamp: req.headers.get('x-overload-timestamp'),
      signature: req.headers.get('x-overload-signature'),
      secret: config.secret,
    });
    if (authError === 'SERVICE_NOT_CONFIGURED') return json(503, { ok: false, error: { code: authError } });
    if (authError) return json(401, { ok: false, error: { code: authError } });

    let payload;
    try {
      payload = JSON.parse(body);
    } catch {
      return json(400, { ok: false, error: { code: 'INVALID_JSON' } });
    }

    if (payload?.type === 'diagnose') {
      if (!config.diagnosticsEnabled) return json(404, { ok: false, error: { code: 'DIAGNOSTICS_DISABLED' } });
      const sendTo = payload.sendTo ? String(payload.sendTo).toLowerCase() : null;
      if (sendTo && !config.diagnosticRecipients.includes(sendTo)) {
        return json(400, { ok: false, error: { code: 'RECIPIENT_NOT_ALLOWED' } });
      }
      const report = await runDiagnostics({ config, createTransport, sendTo });
      log.info?.(`[send-invitation] diagnostics ${report.ok ? 'passed' : 'failed'}: ${report.steps.map((s) => `${s.step}=${s.ok ? 'ok' : s.error}`).join(' ')}`);
      return json(report.ok ? 200 : 502, report);
    }

    if (payload?.type !== 'invitation') return json(400, { ok: false, error: { code: 'UNKNOWN_TYPE' } });
    if (!config.smtp.user || !config.smtp.pass || !config.from) return json(503, { ok: false, error: { code: 'SMTP_NOT_CONFIGURED' } });

    const { value, error } = validateInvitation(payload, config);
    if (error) return json(400, { ok: false, error: { code: 'INVALID_INVITATION', message: error } });

    const message = renderInvitation(value);
    const transport = createTransport(transportOptions(config.smtp));
    try {
      const info = await transport.sendMail({
        from: config.from,
        to: value.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
        headers: value.invitationId ? { 'X-Overload-Invitation': value.invitationId } : undefined,
      });
      const accepted = (info.accepted || []).map(String);
      log.info?.(`[send-invitation] sent invitation ${value.invitationId || ''} accepted=${accepted.length} rejected=${(info.rejected || []).length}`);
      return json(200, {
        ok: accepted.length > 0,
        messageId: info.messageId || null,
        accepted,
        rejected: (info.rejected || []).map(String),
        response: String(info.response || '').slice(0, 80),
      });
    } catch (err) {
      const code = smtpErrorCode(err);
      log.error?.(`[send-invitation] delivery failed: ${code} (${err?.code || 'no code'})`);
      return json(502, { ok: false, error: { code } });
    } finally {
      transport.close?.();
    }
  };
}
