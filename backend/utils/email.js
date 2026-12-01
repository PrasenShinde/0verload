const crypto = require('node:crypto');
const env = require('../config/env');

/**
 * Transactional email. The provider comes from EMAIL_PROVIDER, or is picked automatically:
 *   1. netlify  → INVITATION_SERVICE_URL + INVITATION_SERVICE_SECRET: a Netlify Function relays the
 *                 invitation through GoDaddy Titan SMTP (sale@rubikswork.com). Render's free tier
 *                 blocks outbound SMTP ports, so this is the production path. The function only
 *                 renders the fixed invitation template — it can't be used to send arbitrary email.
 *   2. resend   → RESEND_API_KEY (HTTP API)
 *   3. smtp     → SMTP_HOST via nodemailer (local development / hosts that allow SMTP)
 *   4. none     → nothing is sent; callers fall back to showing the link to the admin.
 * Credentials only ever live in server-side environment variables and are never logged.
 */
let smtpTransport = null;

function provider() {
  const forced = env.email.provider;
  if (['netlify', 'resend', 'smtp', 'none'].includes(forced)) return forced;
  if (env.email.invitationService.url && env.email.invitationService.secret) return 'netlify';
  if (env.email.resendApiKey) return 'resend';
  if (env.email.smtp.host) return 'smtp';
  return 'none';
}

async function sendViaResend({ to, subject, html, text }) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.email.resendApiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.email.from, to: [to], subject, html, text }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Resend responded ${res.status}: ${body.slice(0, 300)}`);
  }
}

async function sendViaSmtp({ to, subject, html, text }) {
  if (!smtpTransport) {
    // eslint-disable-next-line global-require
    const nodemailer = require('nodemailer');
    const { host, port, secure, user, pass } = env.email.smtp;
    smtpTransport = nodemailer.createTransport({ host, port, secure, auth: user ? { user, pass } : undefined });
  }
  await smtpTransport.sendMail({ from: env.email.from, to, subject, html, text });
}

/** HMAC-SHA256 over "<timestamp>.<raw body>" — the Netlify Function recomputes and compares it. */
function signServiceRequest(body, secret, timestamp = Date.now()) {
  const signature = crypto.createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
  return { 'X-Overload-Timestamp': String(timestamp), 'X-Overload-Signature': `sha256=${signature}` };
}

/** Calls the Netlify invitation function. Returns its JSON; throws on transport / HTTP errors. */
async function callInvitationService(payload) {
  const { url, secret, timeoutMs } = env.email.invitationService;
  const body = JSON.stringify(payload);
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...signServiceRequest(body, secret) },
    body,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    const reason = data?.error?.code || data?.error || `HTTP ${res.status}`;
    throw new Error(`Invitation email service failed: ${String(reason).slice(0, 200)}`);
  }
  return data;
}

/** Returns { sent: boolean, provider, error? } and never throws, so a mail outage can't break a request. */
async function sendEmail(message) {
  const p = provider();
  try {
    if (p === 'resend') await sendViaResend(message);
    else if (p === 'smtp') await sendViaSmtp(message);
    else {
      console.log(`[email] No generic email provider configured — not sending "${message.subject}"`);
      return { sent: false, provider: p, error: 'Email delivery is not configured on the server' };
    }
    return { sent: true, provider: p };
  } catch (err) {
    console.error(`[email] Sending "${message.subject}" failed:`, err.message);
    return { sent: false, provider: p, error: 'The email could not be sent' };
  }
}

/**
 * Sends an invitation. `details` = { to, organisationName, inviterName, role, projectNames[], projectRole,
 * acceptUrl, expiresAt, accentHsl, invitationId }. Returns { sent, provider, error?, messageId? }.
 */
async function sendInvitationEmail(details) {
  const p = provider();
  if (p !== 'netlify') {
    const message = invitationEmail(details);
    return sendEmail({ to: details.to, ...message });
  }
  try {
    const result = await callInvitationService({
      type: 'invitation',
      requestId: crypto.randomUUID(),
      invitationId: String(details.invitationId || ''),
      to: details.to,
      organisationName: details.organisationName,
      inviterName: details.inviterName || '',
      role: details.role,
      projectNames: details.projectNames || [],
      projectRole: details.projectRole || 'user',
      acceptUrl: details.acceptUrl,
      expiresAt: new Date(details.expiresAt).toISOString(),
      accentHsl: details.accentHsl || '',
    });
    // Only "sent" when the mail server accepted the recipient.
    const accepted = (result.accepted || []).map((a) => String(a).toLowerCase());
    if (!accepted.includes(details.to.toLowerCase())) {
      return { sent: false, provider: p, error: 'The mail server did not accept the recipient' };
    }
    return { sent: true, provider: p, messageId: result.messageId || null };
  } catch (err) {
    // Log without the URL query, body or any secret.
    console.error('[email] Invitation delivery via Netlify failed:', err.name === 'TimeoutError' ? 'timeout' : err.message);
    return { sent: false, provider: p, error: 'The invitation email could not be sent' };
  }
}

const escapeHtml = (s = '') =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function invitationEmail({ organisationName, inviterName, role, projectNames = [], projectRole, acceptUrl, expiresAt, accentHsl }) {
  const accent = accentHsl ? `hsl(${accentHsl.replace(/ /g, ', ').replace(/,\s*,/g, ',')})` : '#3b5bdb';
  const expires = new Date(expiresAt).toUTCString().replace(' GMT', ' UTC');
  const roleLabel = role === 'admin' ? 'an admin' : 'a member';
  const projectsLine = projectNames.length
    ? `You'll also get access to ${projectNames.join(', ')}${projectRole === 'admin' ? ' as a project admin' : ''}.`
    : '';
  const subject = "You've been invited to join Overload";
  const text = [
    `You have been invited to join ${organisationName} on Overload.`,
    '',
    `${inviterName || 'An admin'} has invited you to collaborate with the ${organisationName} team as ${roleLabel}.`,
    projectsLine,
    '',
    `Review and accept your invitation: ${acceptUrl}`,
    '',
    `This link expires on ${expires} and can be used once. If you weren't expecting it, you can ignore this email.`,
  ]
    .filter((l) => l !== null)
    .join('\n');
  const html = `<!doctype html>
<html><body style="margin:0;background:#f4f5fa;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#151931">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:14px;border:1px solid #e3e6ef">
        <tr><td style="padding:28px 32px 0">
          <div style="font-size:20px;font-weight:800;letter-spacing:-0.02em">Overload</div>
        </td></tr>
        <tr><td style="padding:20px 32px 8px">
          <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3">You have been invited to join ${escapeHtml(organisationName)} on Overload</h1>
          <p style="margin:0 0 8px;font-size:15px;line-height:1.6">
            ${escapeHtml(inviterName || 'An admin')} has invited you to collaborate with the <strong>${escapeHtml(organisationName)}</strong> team as ${roleLabel}.
          </p>
          ${projectsLine ? `<p style="margin:0 0 8px;font-size:15px;line-height:1.6">${escapeHtml(projectsLine)}</p>` : ''}
          <p style="margin:0 0 8px;font-size:15px;line-height:1.6">Click below to review and accept your invitation.</p>
        </td></tr>
        <tr><td style="padding:16px 32px 8px">
          <a href="${escapeHtml(acceptUrl)}" style="display:inline-block;background:${accent};color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:10px">Accept Invitation</a>
        </td></tr>
        <tr><td style="padding:12px 32px 28px;font-size:13px;line-height:1.6;color:#5d6380">
          This invitation expires on ${escapeHtml(expires)} and works once. If the button doesn't work, paste this link into your browser:<br>
          <a href="${escapeHtml(acceptUrl)}" style="color:#5d6380;word-break:break-all">${escapeHtml(acceptUrl)}</a><br><br>
          If you weren't expecting this, you can ignore it — nothing happens until you accept.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
  return { subject, html, text };
}

module.exports = { sendEmail, sendInvitationEmail, invitationEmail, emailProvider: provider, signServiceRequest };
