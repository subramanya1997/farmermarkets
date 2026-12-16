/**
 * The pure half of the review bot's API (docs/review-bot.md): the request
 * body, and the ids the queue hands out. The database work is in
 * src/lib/reviewBot.ts.
 */
import { createHash } from 'node:crypto';
import { z } from 'zod';

export const REVIEW_KINDS = [
  'claim',
  'change',
  'photo',
  'bot_request',
  'legacy_claim',
  'vendor_profile',
  'vendor_application',
  'vendor_document',
] as const;
export type ReviewKind = (typeof REVIEW_KINDS)[number];

const ITEM_ID = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\.[0-9a-f]{12})?$/;

export const reviewDecisionBody = z
  .object({
    kind: z.enum(REVIEW_KINDS),
    /** Exactly as the queue gave it. */
    id: z.string().trim().toLowerCase().regex(ITEM_ID, 'Send the id from GET /api/bot/review-queue'),
    approve: z.boolean(),
    note: z.string().trim().max(1000).optional(),
  })
  .strict()
  .refine((body) => body.kind !== 'vendor_document' || body.approve || Boolean(body.note), {
    path: ['note'],
    message: 'Say what is wrong so the vendor can fix it',
  })
  .refine((body) => body.kind !== 'legacy_claim' || body.approve, {
    path: ['approve'],
    message: 'An older contact-form claim can only be marked as handled: send true',
  });

/**
 * The id the queue gives an item. Some items can change while keeping their
 * row id (a vendor sends a newer profile, a claimant adds a photo). Those
 * carry a short fingerprint of what was shown, so a decision made on an older
 * version is refused instead of publishing something nobody read.
 */
export function queueItemId(rowId: string, shown?: string): string {
  return shown ? `${rowId}.${createHash('sha256').update(shown).digest('hex').slice(0, 12)}` : rowId;
}

export function rowIdOf(itemId: string): string {
  return itemId.split('.')[0];
}
