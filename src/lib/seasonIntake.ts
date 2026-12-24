import { z } from 'zod';
import {
  marketDay, quoteSeason, type SeasonDecisions, type SeasonOffer, type SeasonSubmission,
} from './seasonOffer.ts';
import type { Answers, SeasonQuestion } from './seasonRules.ts';

const cents = z.number().int().min(0).max(10_000_000);
const name = z.string().trim().max(80);
const dates = z.array(z.iso.date()).max(366);
const unique = (values: string[]) => new Set(values.map(value => value.toLowerCase())).size === values.length;

export const offerSchema = z.object({
  timezone: z.string().trim().max(80).refine(value => {
    if (!value) return true; // An incomplete listing can still save a private draft.
    try {
      return /^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)*$/.test(value) && Boolean(marketDay(value));
    } catch { return false; }
  }, 'Check the market location on your listing.'),
  welcome: z.string().trim().max(4000),
  confirmation: z.string().trim().max(4000),
  agreement: z.string().trim().max(12000),
  handbook: z.string().trim().max(2048),
  dates,
  types: z.array(z.object({ name, dailyCents: cents, reviewCents: cents, soldOut: dates })).max(30),
  stalls: z.array(name).max(30),
  plans: z.array(z.object({ name, discountCents: cents })).max(12),
  membershipCents: cents,
  autoDates: z.boolean(),
  autoProducts: z.boolean(),
});

export function publishProblem(offer: SeasonOffer, season: {
  startsOn: string | null; endsOn: string | null; applicationsOpenOn: string | null; applicationsCloseOn: string | null;
}): string | null {
  const { startsOn, endsOn, applicationsOpenOn, applicationsCloseOn } = season;
  if (!offer.timezone) return 'Add the market’s location to its listing before publishing.';
  if (!startsOn || !endsOn || endsOn < startsOn) return 'Save a first and last day in Season before publishing.';
  if ((applicationsOpenOn && applicationsOpenOn > endsOn) || (applicationsCloseOn && applicationsCloseOn > endsOn)) {
    return 'Registration must start and close by the last market day.';
  }
  if (!offer.dates.length || !unique(offer.dates) || offer.dates.some(d => d < startsOn || d > endsOn)) {
    return 'Choose at least one market date. Every date must be unique and within the season.';
  }
  if (offer.types.some(t => !unique(t.soldOut) || t.soldOut.some(day => !offer.dates.includes(day)))) {
    return 'Sold-out dates must match the market schedule.';
  }
  for (const group of [offer.stalls, offer.types.map(t => t.name), offer.plans.map(p => p.name)]) {
    if (!group.length || group.some(v => !v) || !unique(group)) return 'Give each stall, vendor type and payment plan a unique name within its group.';
  }
  if (offer.handbook && !z.url({ protocol: /^https$/ }).safeParse(offer.handbook).success) return 'Use an HTTPS link for the handbook.';
  if (!offer.agreement) return 'Add your vendor agreement before publishing.';
  return null;
}

const requestSchema = z.object({
  revision: z.number().int().positive(),
  type: name, dates, products: z.array(z.string().trim().min(1).max(120)).max(50),
  lead: z.string().trim().max(120), phone: z.string().trim().max(40),
  stall: name, quantity: z.number().int().min(1).max(10),
  preference: z.string().trim().max(2048), plan: name,
  agreed: z.boolean(), signature: z.string().trim().max(120),
});

export const draftSchema = z.object({
  request: requestSchema,
  answers: z.record(z.string().max(48), z.union([z.string().max(1500), z.boolean(), z.number(), z.array(name).max(12)]))
    .refine(a => Object.keys(a).length <= 25),
  category: z.string().max(100),
  message: z.string().max(600),
  stallNote: z.string().max(140),
});

export function prepareSubmission(input: unknown, offer: SeasonOffer, revision: number, userId: string,
  questions: SeasonQuestion[], answers: Answers, now = new Date()):
  | { ok: true; submission: SeasonSubmission; decisions: SeasonDecisions }
  | { ok: false; error: string; fieldErrors: { path: string; message: string }[] } {
  const parsed = requestSchema.safeParse(input);
  if (!parsed.success || parsed.data.revision !== revision) {
    return { ok: false, error: 'Open the current application and review the market requirements before sending.',
      fieldErrors: parsed.success ? [] : parsed.error.issues.map(issue => ({ path: ['request', ...issue.path].join('.'), message: issue.message })) };
  }
  const r = parsed.data;
  const fieldErrors: { path: string; message: string }[] = [];
  const issue = (key: string, message: string) => fieldErrors.push({ path: 'request.' + key, message });
  const type = offer.types.find(t => t.name === r.type);
  const today = marketDay(offer.timezone, now);
  if (!type) issue('type', 'Choose a vendor type.');
  if (!r.dates.length || !unique(r.dates) || r.dates.some(d => d < today || !offer.dates.includes(d) || type?.soldOut.includes(d))) {
    issue('dates', 'Choose available market dates, once each.');
  }
  if (!r.products.length || !unique(r.products)) issue('products', 'List each product once.');
  if (!r.lead) issue('lead', 'Enter the name of the person running the booth.');
  if (!/^[+()\d .-]+$/.test(r.phone) || !/^\d{7,15}$/.test(r.phone.replace(/\D/g, ''))) issue('phone', 'Add a contact number with 7 to 15 digits.');
  if (!offer.stalls.includes(r.stall)) issue('stall', 'Choose a stall.');
  if (!offer.plans.some(p => p.name === r.plan)) issue('plan', 'Choose a payment plan.');
  if (!r.agreed) issue('agreed', 'Review and accept the market agreement.');
  if (!r.signature) issue('signature', 'Type your name to sign.');
  const quote = quoteSeason(offer, r);
  if (fieldErrors.length || !quote) return { ok: false, error: 'Check your application before sending.', fieldErrors };
  r.dates.sort();
  const lines = (names: string[], approved: boolean) => Object.fromEntries(names.map(n => [n, approved ? 'approved' as const : 'pending' as const]));
  return {
    ok: true,
    submission: { request: r, offer, quote, questions, answers, submittedAt: now.toISOString(), userId },
    decisions: { dates: lines(r.dates, offer.autoDates), products: lines(r.products, offer.autoProducts), note: '', version: 0 },
  };
}
