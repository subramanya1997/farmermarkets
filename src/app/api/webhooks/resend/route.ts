/**
 * Delivery events from Resend (sent, delivered, opened, bounced, marked as
 * spam) for organizer messages. Each one moves a recipient's status along
 * (src/lib/marketMessages.ts).
 *
 * Resend signs every webhook with Svix. The signature is checked against
 * the raw body with `RESEND_WEBHOOK_SECRET` before anything is read; an
 * unsigned or stale request gets a 401 and changes nothing. Events about
 * email this feature did not send are acknowledged and ignored.
 */
import { NextResponse } from 'next/server';
import { DatabaseUnavailableError } from '@/db';
import { recordDeliveryEvent } from '@/lib/marketMessages';
import { deliveryEventFrom } from '@/lib/messageRules';
import { verifyWebhook } from '@/lib/messageWebhook';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: 'Webhook is not configured' }, { status: 503 });

  const payload = await request.text();
  if (payload.length > 200_000) return NextResponse.json({ error: 'Too large' }, { status: 413 });
  const valid = verifyWebhook({
    secret,
    id: request.headers.get('svix-id'),
    timestamp: request.headers.get('svix-timestamp'),
    signature: request.headers.get('svix-signature'),
    payload,
  });
  if (!valid) return NextResponse.json({ error: 'Bad signature' }, { status: 401 });

  let body: { type?: unknown; created_at?: unknown; data?: { email_id?: unknown; bounce?: { message?: unknown }; failed?: { reason?: unknown } } };
  try {
    body = JSON.parse(payload);
  } catch {
    return NextResponse.json({ error: 'Bad JSON' }, { status: 400 });
  }
  const event = deliveryEventFrom(body.type);
  const providerId = typeof body.data?.email_id === 'string' ? body.data.email_id : '';
  if (!event || !providerId) return NextResponse.json({ ok: true, ignored: true });

  const when = new Date(typeof body.created_at === 'string' ? body.created_at : Date.now());
  const reason = body.data?.bounce?.message ?? body.data?.failed?.reason;
  try {
    const matched = await recordDeliveryEvent({
      providerId,
      event,
      at: Number.isNaN(when.getTime()) ? new Date() : when,
      detail: typeof reason === 'string' ? reason : null,
    });
    return NextResponse.json({ ok: true, matched });
  } catch (error) {
    if (!(error instanceof DatabaseUnavailableError)) throw error;
    // A 503 makes Resend try again later.
    return NextResponse.json({ error: 'Try again later' }, { status: 503 });
  }
}
