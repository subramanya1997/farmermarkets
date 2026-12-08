/**
 * Vendor paperwork as small pure functions: which of a market's document
 * rules apply to a vendor (by what they sell), how one requirement stands
 * (missing, waiting, expiring, expired, good), how a vendor adds up, and
 * which expiry reminder is due on a given day. No database or framework
 * imports, so node tests cover them directly and client components can use
 * them.
 *
 * The preset library at the bottom is what an organizer turns on with a tap.
 */
import type { ChecklistItem, MarketChecklist } from './vendorProfile.ts';

export type ProductCode = NonNullable<ChecklistItem['applies_to']>[number];

/** Documents running out within this many days count as "expiring soon". */
export const EXPIRING_SOON_DAYS = 30;

/* ------------------------------------------------------------------ *
 * Who needs what
 * ------------------------------------------------------------------ */

/** A rule with no products listed is for every vendor. */
export function requirementApplies(item: Pick<ChecklistItem, 'applies_to'>, products: readonly string[]): boolean {
  if (!item.applies_to || item.applies_to.length === 0) return true;
  return item.applies_to.some((code) => products.includes(code));
}

/** The checklist as one vendor sees it: only the rules for what they sell. */
export function checklistForProducts(checklist: MarketChecklist, products: readonly string[]): MarketChecklist {
  return { ...checklist, items: checklist.items.filter((item) => requirementApplies(item, products)) };
}

/* ------------------------------------------------------------------ *
 * How one requirement stands
 * ------------------------------------------------------------------ */

export type RequirementState =
  /** Required and nothing sent. */
  | 'missing'
  /** The market turned down what was sent. */
  | 'sent_back'
  /** The market asked for a new copy and none has come since. */
  | 'asked'
  /** Sent, but the rule needs an expiry date and the document has none. */
  | 'needs_date'
  | 'expired'
  /** Sent and waiting for the market to look. */
  | 'waiting'
  /** Approved, running out within `EXPIRING_SOON_DAYS`. */
  | 'expiring'
  | 'ok'
  /** Optional and not sent: nothing to do. */
  | 'optional';

export interface SubmissionFacts {
  status: 'pending' | 'approved' | 'rejected';
  /** YYYY-MM-DD, or null when the document has no expiry. */
  expiresOn: string | null;
  /** When the vendor last sent or replaced the document. */
  sentAt: Date;
}

/** Whole days from `today` to `day` (both YYYY-MM-DD); negative once it has passed. */
export function daysUntil(day: string, today: string): number {
  return Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

export function requirementState(
  item: Pick<ChecklistItem, 'required' | 'needs_expiry'>,
  submission: SubmissionFacts | null,
  today: string,
  /** When the market last asked for a new copy of this item, if it did. */
  askedAt?: Date | null,
): RequirementState {
  if (!submission) return item.required ? 'missing' : 'optional';
  if (submission.status === 'rejected') return 'sent_back';
  // A document is good through its expiry date and expired from the day after.
  if (submission.expiresOn && submission.expiresOn < today) return 'expired';
  if (askedAt && askedAt.getTime() > submission.sentAt.getTime()) return 'asked';
  if (item.needs_expiry && !submission.expiresOn) return 'needs_date';
  if (submission.status === 'pending') return 'waiting';
  if (submission.expiresOn && daysUntil(submission.expiresOn, today) <= EXPIRING_SOON_DAYS) return 'expiring';
  return 'ok';
}

/* ------------------------------------------------------------------ *
 * How a vendor stands
 * ------------------------------------------------------------------ */

/** The board's columns, worst first. */
export const COMPLIANCE_BUCKETS = ['expired', 'missing', 'waiting', 'expiring', 'ok'] as const;
export type ComplianceBucket = (typeof COMPLIANCE_BUCKETS)[number];

const BUCKET_OF: Record<RequirementState, ComplianceBucket | null> = {
  expired: 'expired',
  missing: 'missing',
  sent_back: 'missing',
  asked: 'missing',
  needs_date: 'missing',
  waiting: 'waiting',
  expiring: 'expiring',
  ok: 'ok',
  optional: null,
};

export function bucketOf(state: RequirementState): ComplianceBucket | null {
  return BUCKET_OF[state];
}

/** Every bucket a vendor has something in; a vendor with nothing asked of them is 'ok'. */
export function vendorBuckets(states: readonly RequirementState[]): ComplianceBucket[] {
  const found = new Set(states.map(bucketOf).filter((bucket): bucket is ComplianceBucket => bucket !== null));
  const problems = COMPLIANCE_BUCKETS.filter((bucket) => bucket !== 'ok' && found.has(bucket));
  return problems.length ? problems : ['ok'];
}

/** The one status shown on a vendor's row: the worst thing they have going. */
export function worstBucket(states: readonly RequirementState[]): ComplianceBucket {
  return vendorBuckets(states)[0];
}

/** The vendor has to do something about this one (the market does not). */
export function needsVendor(state: RequirementState): boolean {
  return state === 'missing' || state === 'sent_back' || state === 'asked' || state === 'needs_date' || state === 'expired' || state === 'expiring';
}

/* ------------------------------------------------------------------ *
 * Reminders
 * ------------------------------------------------------------------ */

export type ExpiryReminderKind = 'expiry-30' | 'expiry-7' | 'expiry-0';

/** A late run still sends the "expired today" notice for this many days. */
export const EXPIRED_CATCH_UP_DAYS = 3;

/**
 * Which reminder a document is due on `today`: 30 days out, 7 days out, and
 * the day it runs out. Ranges, not exact days, so a missed run catches up
 * the next day; the reminder log sends each kind once per expiry date. A
 * document uploaded with 5 days left gets only the 7 day notice.
 */
export function expiryReminderKind(expiresOn: string, today: string): ExpiryReminderKind | null {
  const days = daysUntil(expiresOn, today);
  if (days > 30 || days < -EXPIRED_CATCH_UP_DAYS) return null;
  if (days <= 0) return 'expiry-0';
  if (days <= 7) return 'expiry-7';
  return 'expiry-30';
}

/** "2026-W50": the ISO week of a day, the period one organizer digest covers. */
export function isoWeek(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  // Thursday of this week decides the ISO year.
  const weekday = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - weekday);
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((date.getTime() - yearStart) / 86_400_000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** "in 12 days", "tomorrow", "today", "3 days ago". */
export function expiryPhrase(expiresOn: string, today: string): string {
  const days = daysUntil(expiresOn, today);
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days === -1) return 'yesterday';
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}

/* ------------------------------------------------------------------ *
 * The library: common rules an organizer turns on with a tap
 * ------------------------------------------------------------------ */

export interface RulePreset {
  id: string;
  label: string;
  description: string;
  /** Empty: every vendor. */
  applies_to: ProductCode[];
  needs_expiry: boolean;
}

export interface RuleGroup {
  id: string;
  title: string;
  /** Who the group's rules are for, in plain words. */
  blurb: string;
  presets: RulePreset[];
}

const rule = (id: string, label: string, description: string, applies_to: ProductCode[], needs_expiry = true): RulePreset => ({
  id,
  label,
  description,
  applies_to,
  needs_expiry,
});

/**
 * Preset ids are stable: they are the checklist item ids, shared by every
 * market that turns the rule on, which is how one upload can answer the same
 * rule at several markets. The first seven ids predate this library.
 */
export const RULE_LIBRARY: RuleGroup[] = [
  {
    id: 'everyone',
    title: 'Every vendor',
    blurb: 'Asked of everyone who sells at your market.',
    presets: [
      rule('liability-insurance', 'Liability insurance', 'Certificate of insurance naming the market as additional insured.', []),
      rule('sellers-permit', "Seller's permit", 'State or city permit to collect sales tax.', [], false),
      rule('business-license', 'Business license', 'City or county business license.', []),
    ],
  },
  {
    id: 'produce',
    title: 'Fruits, vegetables and herbs',
    blurb: 'For growers.',
    presets: [
      rule('producer-certificate', 'Certified producer certificate', 'Proof that you grow what you sell.', ['fresh_produce', 'herbs', 'flowers']),
      rule('organic-certificate', 'Organic certificate', 'Only if you sell products labeled organic.', ['fresh_produce', 'herbs']),
      rule('scale-certificate', 'Scale certification', 'Current seal or registration for a scale used to sell by weight.', ['fresh_produce', 'meat']),
    ],
  },
  {
    id: 'eggs',
    title: 'Eggs',
    blurb: 'For anyone selling eggs.',
    presets: [rule('egg-license', 'Egg handler registration', 'State egg handler, dealer or candling registration.', ['eggs'])],
  },
  {
    id: 'meat',
    title: 'Meat and poultry',
    blurb: 'For anyone selling meat.',
    presets: [
      rule('meat-license', 'Meat sales license', 'State or county license to sell meat or poultry direct to shoppers.', ['meat']),
      rule('meat-inspection', 'Processing and inspection proof', 'Shows the USDA or state inspected plant that processed the meat.', ['meat'], false),
    ],
  },
  {
    id: 'dairy',
    title: 'Dairy and cheese',
    blurb: 'For anyone selling milk, cheese or other dairy.',
    presets: [rule('dairy-license', 'Dairy license', 'State dairy plant or milk handler license.', ['dairy'])],
  },
  {
    id: 'prepared',
    title: 'Prepared food',
    blurb: 'For food made or served on site.',
    presets: [
      rule('health-permit', 'Health permit', 'County health permit for prepared or sampled food.', ['prepared_food']),
      rule('food-handler-card', 'Food handler card', 'Food safety training card for the person at the stall.', ['prepared_food']),
    ],
  },
  {
    id: 'cottage',
    title: 'Cottage food',
    blurb: 'For baked goods, jams and honey made in a home kitchen.',
    presets: [rule('cottage-food-permit', 'Cottage food permit', 'For food made in a home kitchen.', ['baked_goods', 'preserves', 'honey'])],
  },
  {
    id: 'alcohol',
    title: 'Alcohol',
    blurb: 'For wine, beer, cider and spirits.',
    presets: [rule('alcohol-permit', 'Alcohol sales permit', 'State permit to sell or sample alcohol at a farmers market.', ['wine'])],
  },
  {
    id: 'plants',
    title: 'Plants and flowers',
    blurb: 'For live plants, starts and cut flowers.',
    presets: [rule('nursery-license', 'Nursery license', 'State nursery or plant dealer license for live plants.', ['flowers', 'herbs'])],
  },
];

export const RULE_PRESETS: RulePreset[] = RULE_LIBRARY.flatMap((group) => group.presets);

/** A preset as the checklist item it becomes when turned on. */
export function presetItem(preset: RulePreset): ChecklistItem {
  return {
    id: preset.id,
    label: preset.label,
    description: preset.description,
    required: true,
    ...(preset.applies_to.length ? { applies_to: preset.applies_to } : {}),
    ...(preset.needs_expiry ? { needs_expiry: true } : {}),
  };
}
