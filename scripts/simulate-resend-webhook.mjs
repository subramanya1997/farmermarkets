/**
 * Sends a signed, made-up Resend delivery webhook to a local dev server, to
 * see an organizer message's status move without sending real email.
 *
 *   node --env-file=.env.local scripts/simulate-resend-webhook.mjs <provider id> <event> [base url]
 *
 * <provider id> is the `id=log-...` printed in the dev log for each message
 * sent with ORGANIZER_EMAIL_LOG_ONLY=1. <event> is one of: sent, delivered,
 * opened, bounced, complained, failed. Signs with RESEND_WEBHOOK_SECRET the
 * way Resend (Svix) does. Refuses any host that is not local.
 */
import { createHmac, randomUUID } from 'node:crypto';

const [providerId, event = 'delivered', base = 'http://localhost:3000'] = process.argv.slice(2);
const secret = process.env.RESEND_WEBHOOK_SECRET;
if (!providerId || !secret) {
  console.error('Usage: node --env-file=.env.local scripts/simulate-resend-webhook.mjs <provider id> <event> [base url]\nRESEND_WEBHOOK_SECRET must be set.');
  process.exit(1);
}
const url = new URL('/api/webhooks/resend', base);
if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
  console.error('This script only talks to a local dev server.');
  process.exit(1);
}

const payload = JSON.stringify({
  type: `email.${event}`,
  created_at: new Date().toISOString(),
  data: {
    email_id: providerId,
    to: ['someone@example.test'],
    subject: 'Simulated',
    ...(event === 'bounced' ? { bounce: { message: 'The mailbox does not exist', type: 'Permanent', subType: 'General' } } : {}),
    ...(event === 'failed' ? { failed: { reason: 'The email service could not send it' } } : {}),
  },
});
const id = `msg_${randomUUID()}`;
const timestamp = String(Math.floor(Date.now() / 1000));
const signature = createHmac('sha256', Buffer.from(secret.replace(/^whsec_/, ''), 'base64')).update(`${id}.${timestamp}.${payload}`).digest('base64');

const response = await fetch(url, {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'svix-id': id, 'svix-timestamp': timestamp, 'svix-signature': `v1,${signature}` },
  body: payload,
});
console.log(response.status, await response.text());
