/**
 * SMTP connectivity check for the Netlify invitation function, run from your machine or Render shell:
 *
 *   INVITATION_SERVICE_URL=https://<site>.netlify.app/.netlify/functions/send-invitation \
 *   INVITATION_SERVICE_SECRET=<secret> node scripts/verify-email-service.js [--send-to you@example.com]
 *
 * The function must have INVITATION_DIAGNOSTICS_ENABLED=true (and the --send-to address listed in
 * INVITATION_DIAGNOSTIC_RECIPIENTS) — turn diagnostics off again afterwards. It reports, from inside
 * Netlify: DNS lookup, TCP connect to the SMTP port, TLS handshake, SMTP AUTH and (optionally) an
 * actual test email with the mail server's response. No credentials are printed.
 */
require('dotenv').config();
const crypto = require('node:crypto');

async function main() {
  const url = process.env.INVITATION_SERVICE_URL;
  const secret = process.env.INVITATION_SERVICE_SECRET;
  if (!url || !secret) {
    console.error('Set INVITATION_SERVICE_URL and INVITATION_SERVICE_SECRET.');
    process.exit(2);
  }
  const idx = process.argv.indexOf('--send-to');
  const sendTo = idx > -1 ? process.argv[idx + 1] : undefined;
  const body = JSON.stringify({ type: 'diagnose', ...(sendTo && { sendTo }) });
  const ts = String(Date.now());
  const sig = `sha256=${crypto.createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex')}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Overload-Timestamp': ts, 'X-Overload-Signature': sig },
    body,
    signal: AbortSignal.timeout(30000),
  });
  const data = await res.json().catch(() => ({}));
  console.log(`HTTP ${res.status}`);
  console.log(JSON.stringify(data, null, 2));
  process.exit(res.ok && data.ok ? 0 : 1);
}

main().catch((err) => {
  console.error('Request failed:', err.message);
  process.exit(1);
});
