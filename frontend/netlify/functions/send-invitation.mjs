/**
 * POST /.netlify/functions/send-invitation
 *
 * Email delivery for Overload invitations through GoDaddy Professional Email (Titan) SMTP.
 * Called only by the Render API with an HMAC-signed request — see netlify/lib/invitation-mailer.mjs.
 * The Render API stays the source of truth for invitations, tokens, roles and memberships.
 *
 * Environment (Netlify → Site configuration → Environment variables, scope: Functions):
 *   INVITATION_SERVICE_SECRET   shared with the Render API (≥ 32 random characters)
 *   TITAN_SMTP_HOST=smtpout.secureserver.net   TITAN_SMTP_PORT=465   TITAN_SMTP_SECURE=true
 *   TITAN_SMTP_USER=sale@rubikswork.com        TITAN_SMTP_PASSWORD=<mailbox password>
 *   MAIL_FROM=Overload <sale@rubikswork.com>
 *   INVITATION_ALLOWED_ORIGINS   optional; defaults to the site URL (accept links must point there)
 *   INVITATION_DIAGNOSTICS_ENABLED=true + INVITATION_DIAGNOSTIC_RECIPIENTS=a@b.com   only while testing SMTP
 */
import nodemailer from 'nodemailer';
import { createHandler } from '../lib/invitation-mailer.mjs';

export default createHandler({ createTransport: (options) => nodemailer.createTransport(options) });
