/**
 * The rules of shopper updates: short notes a market's managers post on
 * their market page ("Closed Saturday for the parade"). Who may post, what a
 * valid update looks like, and which ones shoppers see right now. Kept free
 * of database and framework imports so node tests cover them directly.
 *
 * Updates sit beside the listing. They never change `market_overrides` or
 * the dataset, and they go away on their own when `endsAt` passes.
 */
import { z } from 'zod';
import {
  MAX_SCHEDULE_AHEAD_DAYS,
  MAX_UPDATE_DAYS,
  MAX_UPDATE_LENGTH,
} from './marketUpdateTiming.ts';

// The limits and the "which updates show now" rules live in
// `marketUpdateTiming.ts`, which the public market page loads; everything
// here that validates input needs zod and stays out of that page's scripts.
export * from './marketUpdateTiming.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Plain text only: control characters out, at most one blank line, no surrounding space. */
export function cleanUpdateBody(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const instant = z
  .string()
  .max(40)
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Pick a date')
  .transform((value) => new Date(value));

export const marketUpdateInputSchema = z.object({
  body: z
    .string()
    .max(MAX_UPDATE_LENGTH * 2)
    .transform(cleanUpdateBody)
    .pipe(
      z
        .string()
        .min(3, 'Write a short update for shoppers')
        .max(MAX_UPDATE_LENGTH, `Keep it under ${MAX_UPDATE_LENGTH} characters`),
    ),
  startsAt: instant,
  endsAt: instant,
});

export interface MarketUpdateInput {
  body: string;
  startsAt: Date;
  endsAt: Date;
}

export type ParsedMarketUpdate = { ok: true; data: MarketUpdateInput } | { ok: false; error: string };

/**
 * Checks an update from the form. `startsAt` and `endsAt` are instants the
 * browser computed from the dates the organizer picked, in their own time
 * zone, so "until Saturday" means the end of Saturday where the market is.
 */
export function parseMarketUpdate(input: unknown, now: Date): ParsedMarketUpdate {
  const parsed = marketUpdateInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Check the update and try again.' };
  const { body, startsAt, endsAt } = parsed.data;
  if (endsAt.getTime() <= startsAt.getTime()) return { ok: false, error: 'The end date has to be after the start date.' };
  if (endsAt.getTime() <= now.getTime()) return { ok: false, error: 'Pick an end date that has not passed yet.' };
  if (endsAt.getTime() - startsAt.getTime() > MAX_UPDATE_DAYS * DAY_MS) {
    return { ok: false, error: `An update can stay up for ${MAX_UPDATE_DAYS} days at most. For lasting changes, edit the listing.` };
  }
  if (startsAt.getTime() - now.getTime() > MAX_SCHEDULE_AHEAD_DAYS * DAY_MS) {
    return { ok: false, error: 'Pick a start date within the next year.' };
  }
  return { ok: true, data: { body, startsAt, endsAt } };
}
