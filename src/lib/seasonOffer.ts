import type { SeasonQuestion, Answers, SeasonCategories } from './seasonRules';

export interface SeasonOffer {
  timezone: string;
  welcome: string;
  confirmation: string;
  agreement: string;
  handbook: string;
  dates: string[];
  types: { name: string; dailyCents: number; reviewCents: number; soldOut: string[] }[];
  stalls: string[];
  plans: { name: string; discountCents: number }[];
  membershipCents: number;
  autoDates: boolean;
  autoProducts: boolean;
}

export interface SeasonRequest {
  revision: number;
  type: string;
  dates: string[];
  products: string[];
  lead: string;
  phone: string;
  stall: string;
  quantity: number;
  preference: string;
  plan: string;
  agreed: boolean;
  signature: string;
}

export interface SeasonDraft {
  request: SeasonRequest;
  answers: Answers;
  category: string;
  message: string;
  stallNote: string;
}

export interface SeasonQuote {
  reviewCents: number;
  membershipCents: number;
  dailyCents: number;
  discountCents: number;
  totalCents: number;
}

export interface SeasonSubmission {
  offer: SeasonOffer;
  request: SeasonRequest;
  quote: SeasonQuote;
  questions: SeasonQuestion[];
  answers: Answers;
  submittedAt: string;
  userId: string;
}

export type LineStatus = 'pending' | 'approved' | 'declined';
export interface SeasonDecisions {
  dates: Record<string, LineStatus>;
  products: Record<string, LineStatus>;
  note: string;
  version: number;
  reviewedAt?: string;
  reviewedBy?: string;
}

export interface PublishedForm {
  /** Set by Postgres at publication. Closes at the start of the following local day. */
  opensAt?: string | null;
  closesAt?: string;
  revision: number;
  offer: SeasonOffer;
  questions: SeasonQuestion[];
  categories: SeasonCategories;
  name: string;
  startsOn: string | null;
  endsOn: string | null;
  applicationsOpenOn: string | null;
  applicationsCloseOn: string | null;
  publishedAt: string;
  publishedBy: string;
}

export function emptyOffer(): SeasonOffer {
  return {
    timezone: '', welcome: '', confirmation: '', agreement: '', handbook: '',
    dates: [], types: [{ name: 'Vendor', dailyCents: 0, reviewCents: 0, soldOut: [] }],
    stalls: ['10 × 10 ft'], plans: [{ name: 'Standard', discountCents: 0 }], membershipCents: 0,
    autoDates: false, autoProducts: false,
  };
}

/** Use the signed rate, including the stall quantity and any daily discount. */
export function estimateForDates(quote: Omit<SeasonQuote, 'totalCents'>, count: number): number {
  return quote.reviewCents + quote.membershipCents + count * (quote.dailyCents - quote.discountCents);
}

export function quoteSeason(offer: SeasonOffer, request: SeasonRequest): SeasonQuote | null {
  const type = offer.types.find(t => t.name === request.type);
  const plan = offer.plans.find(p => p.name === request.plan);
  if (!type || !plan) return null;
  const dailyCents = type.dailyCents * request.quantity;
  const discountCents = Math.min(dailyCents, plan.discountCents);
  const rates = { reviewCents: type.reviewCents, membershipCents: offer.membershipCents, dailyCents, discountCents };
  return { ...rates, totalCents: estimateForDates(rates, request.dates.length) };
}

/** An empty exact schedule never falls back to the legacy weekday schedule. */
export function approvedSeasonDates(decisions: SeasonDecisions | null): string[] | null {
  return decisions ? Object.keys(decisions.dates).filter(day => decisions.dates[day] === 'approved').sort() : null;
}

export { dayIn as marketDay } from './offeringDays.ts';
