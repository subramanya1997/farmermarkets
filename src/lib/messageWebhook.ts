/**
 * Checks that a webhook really came from the email provider. Resend signs
 * with Svix: an HMAC-SHA256 of `id.timestamp.body` under the endpoint's
 * secret. Pure, so node tests cover it.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

/** How far a webhook's timestamp may be from now before it is refused as a replay. */
export const WEBHOOK_TOLERANCE_SECONDS = 5 * 60;

export function signWebhook(secret: string, id: string, timestamp: string, payload: string): string {
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  return createHmac('sha256', key).update(`${id}.${timestamp}.${payload}`).digest('base64');
}

/**
 * True when the `svix-signature` header carries a valid `v1` signature of
 * this exact body, made with our secret, within the last few minutes.
 */
export function verifyWebhook(input: {
  secret: string;
  id: string | null;
  timestamp: string | null;
  signature: string | null;
  payload: string;
  now?: number;
}): boolean {
  const { secret, id, timestamp, signature, payload } = input;
  if (!secret || !id || !timestamp || !signature) return false;
  const seconds = Number(timestamp);
  if (!Number.isFinite(seconds)) return false;
  if (Math.abs((input.now ?? Date.now()) / 1000 - seconds) > WEBHOOK_TOLERANCE_SECONDS) return false;
  const expected = Buffer.from(signWebhook(secret, id, timestamp, payload), 'base64');
  return signature.split(' ').some((part) => {
    const [version, value] = part.split(',');
    if (version !== 'v1' || !value) return false;
    const given = Buffer.from(value, 'base64');
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}
