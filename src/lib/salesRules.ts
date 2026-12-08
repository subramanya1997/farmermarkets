/**
 * Rules for sales reporting, the SNAP and token log and the organizer's
 * reports. Pure functions with no database or framework imports, so the
 * forms, the server code and the tests (`bun run test:sales`) share them.
 *
 * Amounts are whole cents. Days are calendar days (YYYY-MM-DD).
 */
import { z } from 'zod';
import { addDays, isoDay, weekdayOf, type DayRange } from './offeringDays.ts';

/* ------------------------------------------------------------------ *
 * What a market asks for
 * ------------------------------------------------------------------ */

export const SALES_SPLITS = ['cash', 'card', 'snap', 'tokens', 'incentives'] as const;
export type SalesSplit = (typeof SALES_SPLITS)[number];

export const SPLIT_LABELS: Record<SalesSplit, string> = {
  cash: 'Cash',
  card: 'Card',
  snap: 'SNAP/EBT',
  tokens: 'Market tokens',
  incentives: 'Other incentive programs',
};

export const SPLIT_HINTS: Record<SalesSplit, string> = {
  cash: 'Bills and coins',
  card: 'Credit, debit and phone payments',
  snap: 'SNAP or EBT dollars you took',
  tokens: 'Tokens from the market booth',
  incentives: 'Double Up, WIC, senior coupons and the like',
};

export interface SalesSettings {
  enabled: boolean;
  splits: SalesSplit[];
}

/** On, total only: what every market gets with no setup. */
export const DEFAULT_SALES_SETTINGS: SalesSettings = { enabled: true, splits: [] };

export const salesSettingsSchema = z
  .object({
    enabled: z.boolean(),
    splits: z.array(z.enum(SALES_SPLITS)).max(SALES_SPLITS.length),
  })
  .strict();

/** A stored settings row re-read defensively; anything odd falls back to the defaults. */
export function readSalesSettings(row: { enabled?: unknown; splits?: unknown } | null | undefined): SalesSettings {
  if (!row) return DEFAULT_SALES_SETTINGS;
  const stored = Array.isArray(row.splits) ? row.splits : [];
  return {
    enabled: row.enabled !== false,
    splits: SALES_SPLITS.filter((split) => stored.includes(split)),
  };
}

/* ------------------------------------------------------------------ *
 * Money
 * ------------------------------------------------------------------ */

/** Ten million dollars: far above any market day, well inside a 32-bit integer of cents. */
export const MAX_CENTS = 1_000_000_000;

/**
 * "1,234.5", "$40" or 40 as cents. Empty is null. Anything that is not a
 * plain non-negative amount is 'invalid'.
 */
export function parseMoney(input: unknown): number | null | 'invalid' {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input < 0) return 'invalid';
    const cents = Math.round(input * 100);
    return cents > MAX_CENTS ? 'invalid' : cents;
  }
  if (typeof input !== 'string') return 'invalid';
  const text = input.trim().replace(/^\$/, '').replaceAll(',', '').trim();
  if (text === '') return null;
  if (!/^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(text)) return 'invalid';
  const [whole, fraction = ''] = text.split('.');
  const cents = Number(whole || '0') * 100 + Number(fraction.padEnd(2, '0') || '0');
  return cents > MAX_CENTS ? 'invalid' : cents;
}

/** "$1,234.50", or "$1,234" when there are no cents. */
export function formatMoney(cents: number): string {
  const whole = cents % 100 === 0;
  return (cents / 100).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  });
}

/** "1234.50" for a spreadsheet cell or a form field. */
export function moneyCell(cents: number | null | undefined): string {
  return cents === null || cents === undefined ? '' : (cents / 100).toFixed(2);
}

/** "40" or "40.50": what a form field shows for a stored amount. */
export function moneyInput(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return '';
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
}

/* ------------------------------------------------------------------ *
 * A vendor's entry for one market day
 * ------------------------------------------------------------------ */

/** How far back an entry can be added or fixed. */
export const MAX_DAYS_BACK = 730;

export interface SalesEntry {
  day: string;
  absent: boolean;
  totalCents: number;
  splits: Record<SalesSplit, number | null>;
  note: string | null;
}

export type FieldError = { path: string; message: string };

const EMPTY_SPLITS: Record<SalesSplit, number | null> = { cash: null, card: null, snap: null, tokens: null, incentives: null };

/** May sales be entered for this day? Today and the past, never the future. */
export function reportableDay(day: string, today: DayRange): boolean {
  return isoDay(day) !== null && day <= today.to && day >= addDays(today.to, -MAX_DAYS_BACK);
}

/**
 * Checks what the entry form sent. The total is the only thing asked for;
 * when it is left empty and a split was filled in, the total is their sum.
 * A split can never add up to more than the total.
 */
export function parseSalesEntry(input: unknown, today: DayRange): { ok: true; entry: SalesEntry } | { ok: false; errors: FieldError[] } {
  const source = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  const errors: FieldError[] = [];
  const day = typeof source.day === 'string' ? source.day : '';
  if (!isoDay(day)) errors.push({ path: 'day', message: 'Pick the market day' });
  else if (day > today.to) errors.push({ path: 'day', message: 'That day has not happened yet' });
  else if (!reportableDay(day, today)) errors.push({ path: 'day', message: 'That day is too far back to change' });

  const noteText = typeof source.note === 'string' ? source.note.trim().slice(0, 300) : '';
  const note = noteText || null;

  if (source.absent === true) {
    if (errors.length) return { ok: false, errors };
    return { ok: true, entry: { day, absent: true, totalCents: 0, splits: { ...EMPTY_SPLITS }, note } };
  }

  const splits: Record<SalesSplit, number | null> = { ...EMPTY_SPLITS };
  let splitSum = 0;
  let anySplit = false;
  for (const split of SALES_SPLITS) {
    const cents = parseMoney(source[split]);
    if (cents === 'invalid') {
      errors.push({ path: split, message: 'Enter an amount like 40 or 40.50' });
      continue;
    }
    splits[split] = cents;
    if (cents !== null) {
      splitSum += cents;
      anySplit = true;
    }
  }

  const total = parseMoney(source.total);
  let totalCents = 0;
  if (total === 'invalid') errors.push({ path: 'total', message: 'Enter an amount like 250 or 250.75' });
  else if (total === null) {
    if (anySplit) totalCents = splitSum;
    else errors.push({ path: 'total', message: 'Enter your total sales for the day' });
  } else {
    totalCents = total;
    if (splitSum > total) errors.push({ path: 'total', message: 'Your split adds up to more than your total' });
  }
  if (totalCents > MAX_CENTS) errors.push({ path: 'total', message: 'That total is too large' });

  if (errors.length) return { ok: false, errors };
  return { ok: true, entry: { day, absent: false, totalCents, splits, note } };
}

/* ------------------------------------------------------------------ *
 * Which market days to ask about
 * ------------------------------------------------------------------ */

/** The most recent days (newest first) that fall on one of `weekdays`, up to and including `until`. */
export function pastMarketDays(until: string, weekdays: readonly string[], count = 6, lookback = 60): string[] {
  const days: string[] = [];
  if (weekdays.length === 0) return days;
  for (let offset = 0; offset <= lookback && days.length < count; offset += 1) {
    const day = addDays(until, -offset);
    if (weekdays.includes(weekdayOf(day))) days.push(day);
  }
  return days;
}

/** How long the dashboard keeps asking about a market day. */
export const REMINDER_DAYS = 7;

/**
 * The market day to gently ask about: the latest day the vendor attends in
 * the last week that has started everywhere (`today.from`), is not before
 * they were approved, and has no entry yet. Null when there is nothing to ask.
 */
export function unreportedDay(input: {
  today: DayRange;
  weekdays: readonly string[];
  reportedDays: ReadonlySet<string> | readonly string[];
  approvedOn?: string | null;
}): string | null {
  const reported = input.reportedDays instanceof Set ? input.reportedDays : new Set(input.reportedDays as readonly string[]);
  const [latest] = pastMarketDays(input.today.from, input.weekdays, 1, REMINDER_DAYS - 1);
  if (!latest) return null;
  if (input.approvedOn && latest < input.approvedOn) return null;
  return reported.has(latest) ? null : latest;
}

/** Weekdays a vendor sells on: the application's days plus the weekdays of earlier entries. */
export function sellingWeekdays(applicationDays: readonly string[], reportedDays: readonly string[]): string[] {
  return [...new Set([...applicationDays, ...reportedDays.map(weekdayOf)])];
}

/* ------------------------------------------------------------------ *
 * Date ranges for reports
 * ------------------------------------------------------------------ */

export const RANGE_PRESETS = ['year', '30d', '90d', 'last-year', 'all', 'custom'] as const;
export type RangePreset = (typeof RANGE_PRESETS)[number];

export const RANGE_LABELS: Record<RangePreset, string> = {
  year: 'This year',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
  'last-year': 'Last year',
  all: 'All time',
  custom: 'Custom',
};

export interface ReportRange {
  preset: RangePreset;
  from: string;
  to: string;
  label: string;
}

/** The earliest day "All time" reaches back to. */
export const ALL_TIME_FROM = '2000-01-01';

const RANGE_DAY = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

export function formatDay(day: string): string {
  return RANGE_DAY.format(new Date(`${day}T00:00:00Z`));
}

/**
 * The range a report covers, from `?range=` (and `?from=`, `?to=` for a
 * custom one). Anything unreadable falls back to this year so far, which is
 * what a season report usually wants.
 */
export function resolveRange(params: { range?: unknown; from?: unknown; to?: unknown }, today: string): ReportRange {
  const year = today.slice(0, 4);
  const preset = (RANGE_PRESETS as readonly string[]).includes(String(params.range)) ? (params.range as RangePreset) : 'year';
  const named = (from: string, to: string): ReportRange => ({ preset, from, to, label: RANGE_LABELS[preset] });
  switch (preset) {
    case '30d':
      return named(addDays(today, -29), today);
    case '90d':
      return named(addDays(today, -89), today);
    case 'last-year': {
      const last = String(Number(year) - 1);
      return { preset, from: `${last}-01-01`, to: `${last}-12-31`, label: last };
    }
    case 'all':
      return named(ALL_TIME_FROM, today);
    case 'custom': {
      const from = isoDay(params.from);
      const to = isoDay(params.to);
      if (from && to && from <= to) return { preset, from, to, label: `${formatDay(from)} to ${formatDay(to)}` };
      break;
    }
    default:
      break;
  }
  return { preset: 'year', from: `${year}-01-01`, to: today, label: `${year} so far` };
}

/** The query string that reproduces a range, for links and downloads. */
export function rangeQuery(range: ReportRange): string {
  return range.preset === 'custom' ? `range=custom&from=${range.from}&to=${range.to}` : `range=${range.preset}`;
}

export function inRange(day: string, range: Pick<ReportRange, 'from' | 'to'>): boolean {
  return day >= range.from && day <= range.to;
}

/* ------------------------------------------------------------------ *
 * Sales reports
 * ------------------------------------------------------------------ */

export interface SaleRow {
  vendorId: string;
  vendorName: string;
  /** The vendor's first product category, or null. */
  category: string | null;
  day: string;
  absent: boolean;
  totalCents: number;
  cashCents: number | null;
  cardCents: number | null;
  snapCents: number | null;
  tokenCents: number | null;
  incentiveCents: number | null;
  note: string | null;
  source: string;
}

export interface SalesTotals {
  totalCents: number;
  cashCents: number;
  cardCents: number;
  snapCents: number;
  tokenCents: number;
  incentiveCents: number;
  /** Entries with sales (not "was not there"). */
  reports: number;
}

const zeroTotals = (): SalesTotals => ({ totalCents: 0, cashCents: 0, cardCents: 0, snapCents: 0, tokenCents: 0, incentiveCents: 0, reports: 0 });

function add(totals: SalesTotals, row: SaleRow) {
  if (row.absent) return;
  totals.totalCents += row.totalCents;
  totals.cashCents += row.cashCents ?? 0;
  totals.cardCents += row.cardCents ?? 0;
  totals.snapCents += row.snapCents ?? 0;
  totals.tokenCents += row.tokenCents ?? 0;
  totals.incentiveCents += row.incentiveCents ?? 0;
  totals.reports += 1;
}

export function salesTotals(rows: readonly SaleRow[]): SalesTotals {
  const totals = zeroTotals();
  for (const row of rows) add(totals, row);
  return totals;
}

export interface DaySales extends SalesTotals {
  day: string;
  /** Vendors who reported sales that day. */
  vendors: number;
}

/** One line per market day that has any sales, oldest first. */
export function salesByDay(rows: readonly SaleRow[]): DaySales[] {
  const days = new Map<string, DaySales>();
  for (const row of rows) {
    if (row.absent) continue;
    let entry = days.get(row.day);
    if (!entry) days.set(row.day, (entry = { ...zeroTotals(), day: row.day, vendors: 0 }));
    add(entry, row);
    entry.vendors += 1;
  }
  return [...days.values()].sort((a, b) => (a.day < b.day ? -1 : 1));
}

export interface VendorSales extends SalesTotals {
  vendorId: string;
  vendorName: string;
  category: string | null;
  /** Market days with sales. */
  days: number;
  averageCents: number;
}

/** One line per vendor, biggest first. */
export function salesByVendor(rows: readonly SaleRow[]): VendorSales[] {
  const vendors = new Map<string, VendorSales>();
  for (const row of rows) {
    if (row.absent) continue;
    let entry = vendors.get(row.vendorId);
    if (!entry) {
      vendors.set(row.vendorId, (entry = { ...zeroTotals(), vendorId: row.vendorId, vendorName: row.vendorName, category: row.category, days: 0, averageCents: 0 }));
    }
    add(entry, row);
    entry.days += 1;
  }
  return [...vendors.values()]
    .map((entry) => ({ ...entry, averageCents: entry.days ? Math.round(entry.totalCents / entry.days) : 0 }))
    .sort((a, b) => b.totalCents - a.totalCents || a.vendorName.localeCompare(b.vendorName));
}

export interface CategorySales {
  /** A product code, or null for vendors with no category. */
  category: string | null;
  totalCents: number;
  vendors: number;
}

/**
 * Sales by the vendor's main product category (the first one on their
 * profile). A vendor reports one number per day, so it cannot be split
 * across everything they sell.
 */
export function salesByCategory(rows: readonly SaleRow[]): CategorySales[] {
  const categories = new Map<string | null, { totalCents: number; vendors: Set<string> }>();
  for (const row of rows) {
    if (row.absent) continue;
    let entry = categories.get(row.category);
    if (!entry) categories.set(row.category, (entry = { totalCents: 0, vendors: new Set() }));
    entry.totalCents += row.totalCents;
    entry.vendors.add(row.vendorId);
  }
  return [...categories.entries()]
    .map(([category, entry]) => ({ category, totalCents: entry.totalCents, vendors: entry.vendors.size }))
    .sort((a, b) => b.totalCents - a.totalCents);
}

/* ------------------------------------------------------------------ *
 * The SNAP and token log
 * ------------------------------------------------------------------ */

export const TOKEN_KINDS = ['snap', 'match', 'card'] as const;
export type TokenKind = (typeof TOKEN_KINDS)[number];

export const TOKEN_LABELS: Record<TokenKind, string> = {
  snap: 'SNAP/EBT',
  match: 'Matching dollars',
  card: 'Card tokens',
};

export const TOKEN_HINTS: Record<TokenKind, string> = {
  snap: 'SNAP or EBT dollars swiped at your booth for tokens',
  match: 'Bonus dollars you gave out, like Double Up Food Bucks',
  card: 'Tokens sold for debit or credit cards',
};

export interface TokenIssue {
  day: string;
  kind: TokenKind;
  issuedCents: number;
  transactions: number | null;
}

export interface TokenRedemption {
  day: string;
  kind: TokenKind;
  vendorId: string | null;
  vendorName: string;
  redeemedCents: number;
}

export function isTokenKind(value: unknown): value is TokenKind {
  return (TOKEN_KINDS as readonly unknown[]).includes(value);
}

export interface LedgerDay {
  day: string;
  issued: Record<TokenKind, number>;
  redeemed: Record<TokenKind, number>;
  transactions: number;
  issuedCents: number;
  redeemedCents: number;
  /** Issued minus redeemed since the very first entry: tokens still out with shoppers. */
  balanceCents: number;
}

const zeroKinds = (): Record<TokenKind, number> => ({ snap: 0, match: 0, card: 0 });

/**
 * One line per market day in the log, oldest first, with the running
 * balance. Pass every entry the market has, so a range can start from the
 * right opening balance (`ledgerInRange`).
 */
export function tokenLedger(issues: readonly TokenIssue[], redemptions: readonly TokenRedemption[]): LedgerDay[] {
  const days = new Map<string, LedgerDay>();
  const at = (day: string) => {
    let entry = days.get(day);
    if (!entry) {
      days.set(day, (entry = { day, issued: zeroKinds(), redeemed: zeroKinds(), transactions: 0, issuedCents: 0, redeemedCents: 0, balanceCents: 0 }));
    }
    return entry;
  };
  for (const issue of issues) {
    const entry = at(issue.day);
    entry.issued[issue.kind] += issue.issuedCents;
    entry.issuedCents += issue.issuedCents;
    entry.transactions += issue.transactions ?? 0;
  }
  for (const redemption of redemptions) {
    const entry = at(redemption.day);
    entry.redeemed[redemption.kind] += redemption.redeemedCents;
    entry.redeemedCents += redemption.redeemedCents;
  }
  const ordered = [...days.values()].sort((a, b) => (a.day < b.day ? -1 : 1));
  let balance = 0;
  for (const entry of ordered) {
    balance += entry.issuedCents - entry.redeemedCents;
    entry.balanceCents = balance;
  }
  return ordered;
}

export interface LedgerSummary {
  days: LedgerDay[];
  openingCents: number;
  closingCents: number;
  issued: Record<TokenKind, number>;
  redeemed: Record<TokenKind, number>;
  issuedCents: number;
  redeemedCents: number;
  transactions: number;
}

/** The part of a ledger inside a range, with the balance it opened and closed on. */
export function ledgerInRange(ledger: readonly LedgerDay[], range: Pick<ReportRange, 'from' | 'to'>): LedgerSummary {
  const before = ledger.filter((entry) => entry.day < range.from);
  const days = ledger.filter((entry) => inRange(entry.day, range));
  const openingCents = before.at(-1)?.balanceCents ?? 0;
  const summary: LedgerSummary = {
    days,
    openingCents,
    closingCents: days.at(-1)?.balanceCents ?? openingCents,
    issued: zeroKinds(),
    redeemed: zeroKinds(),
    issuedCents: 0,
    redeemedCents: 0,
    transactions: 0,
  };
  for (const entry of days) {
    for (const kind of TOKEN_KINDS) {
      summary.issued[kind] += entry.issued[kind];
      summary.redeemed[kind] += entry.redeemed[kind];
    }
    summary.issuedCents += entry.issuedCents;
    summary.redeemedCents += entry.redeemedCents;
    summary.transactions += entry.transactions;
  }
  return summary;
}

export interface VendorRedemptions {
  key: string;
  vendorId: string | null;
  vendorName: string;
  redeemed: Record<TokenKind, number>;
  redeemedCents: number;
}

/** The same vendor across days: by account when there is one, otherwise by name. */
export function redemptionKey(row: { vendorId: string | null; vendorName: string }): string {
  return row.vendorId ? `id:${row.vendorId}` : `name:${row.vendorName.trim().toLowerCase()}`;
}

/** What each vendor turned in, biggest first: the list a market pays vendors back from. */
export function redemptionsByVendor(redemptions: readonly TokenRedemption[]): VendorRedemptions[] {
  const vendors = new Map<string, VendorRedemptions>();
  for (const row of redemptions) {
    const key = redemptionKey(row);
    let entry = vendors.get(key);
    if (!entry) vendors.set(key, (entry = { key, vendorId: row.vendorId, vendorName: row.vendorName, redeemed: zeroKinds(), redeemedCents: 0 }));
    entry.redeemed[row.kind] += row.redeemedCents;
    entry.redeemedCents += row.redeemedCents;
  }
  return [...vendors.values()].sort((a, b) => b.redeemedCents - a.redeemedCents || a.vendorName.localeCompare(b.vendorName));
}

export const MAX_REDEMPTION_VENDORS = 300;

export interface TokenDayInput {
  day: string;
  issues: TokenIssue[];
  redemptions: TokenRedemption[];
}

/**
 * Checks one market day of the booth log as the form sends it:
 * `{ day, issued: { snap: { amount, transactions } }, redeemed: [{ vendorId, vendorName, snap, match, card }] }`.
 * Empty and zero amounts are dropped, so saving an empty day clears it.
 */
export function parseTokenDay(input: unknown, today: DayRange): { ok: true; value: TokenDayInput } | { ok: false; error: string } {
  const source = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  const day = typeof source.day === 'string' ? source.day : '';
  if (!isoDay(day)) return { ok: false, error: 'Pick the market day.' };
  if (!reportableDay(day, today)) return { ok: false, error: day > today.to ? 'That day has not happened yet.' : 'That day is too far back to change.' };

  const issues: TokenIssue[] = [];
  const issued = source.issued && typeof source.issued === 'object' ? (source.issued as Record<string, unknown>) : {};
  for (const kind of TOKEN_KINDS) {
    const row = issued[kind] && typeof issued[kind] === 'object' ? (issued[kind] as Record<string, unknown>) : {};
    const cents = parseMoney(row.amount);
    if (cents === 'invalid') return { ok: false, error: `Check the ${TOKEN_LABELS[kind]} amount handed out. Use numbers like 120 or 120.50.` };
    const rawCount = typeof row.transactions === 'string' ? row.transactions.trim() : row.transactions;
    let transactions: number | null = null;
    if (rawCount !== '' && rawCount !== null && rawCount !== undefined) {
      const count = Number(rawCount);
      if (!Number.isInteger(count) || count < 0 || count > 100_000) return { ok: false, error: `Check the number of ${TOKEN_LABELS[kind]} shoppers.` };
      transactions = count;
    }
    if ((cents ?? 0) > 0 || (transactions ?? 0) > 0) issues.push({ day, kind, issuedCents: cents ?? 0, transactions });
  }

  const redemptions: TokenRedemption[] = [];
  const seen = new Set<string>();
  const list = Array.isArray(source.redeemed) ? source.redeemed.slice(0, MAX_REDEMPTION_VENDORS) : [];
  for (const item of list) {
    const row = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
    const vendorName = typeof row.vendorName === 'string' ? row.vendorName.trim().replace(/\s+/g, ' ').slice(0, 120) : '';
    const vendorId = typeof row.vendorId === 'string' && /^[0-9a-f-]{36}$/.test(row.vendorId) ? row.vendorId : null;
    const amounts: [TokenKind, number][] = [];
    for (const kind of TOKEN_KINDS) {
      const cents = parseMoney(row[kind]);
      if (cents === 'invalid') return { ok: false, error: `Check the ${TOKEN_LABELS[kind]} amount for ${vendorName || 'a vendor'}. Use numbers like 35 or 35.50.` };
      if (cents) amounts.push([kind, cents]);
    }
    if (amounts.length === 0) continue;
    if (!vendorName) return { ok: false, error: 'Add a name for every vendor with an amount.' };
    const key = redemptionKey({ vendorId, vendorName });
    if (seen.has(key)) return { ok: false, error: `${vendorName} is listed twice. Put their tokens on one line.` };
    seen.add(key);
    for (const [kind, redeemedCents] of amounts) redemptions.push({ day, kind, vendorId, vendorName, redeemedCents });
  }
  return { ok: true, value: { day, issues, redemptions } };
}

/* ------------------------------------------------------------------ *
 * Applications over time
 * ------------------------------------------------------------------ */

export interface ApplicationPoint {
  /** YYYY-MM. */
  month: string;
  received: number;
  approved: number;
  denied: number;
  waiting: number;
}

const MONTH_LABEL = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });

export function monthLabel(month: string): string {
  return MONTH_LABEL.format(new Date(`${month}-01T00:00:00Z`));
}

/** Applications by the month they were sent, oldest first, with how each one stands today. */
export function applicationsByMonth(rows: readonly { day: string; status: string }[]): ApplicationPoint[] {
  const months = new Map<string, ApplicationPoint>();
  for (const row of rows) {
    const month = row.day.slice(0, 7);
    let entry = months.get(month);
    if (!entry) months.set(month, (entry = { month, received: 0, approved: 0, denied: 0, waiting: 0 }));
    entry.received += 1;
    if (row.status === 'approved') entry.approved += 1;
    else if (row.status === 'denied') entry.denied += 1;
    else if (row.status === 'pending') entry.waiting += 1;
  }
  return [...months.values()].sort((a, b) => (a.month < b.month ? -1 : 1));
}

/* ------------------------------------------------------------------ *
 * Small helpers
 * ------------------------------------------------------------------ */

export function plural(n: number, one: string, many: string): string {
  return `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
}

/** A file-name-safe slug part. */
export function fileSlug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'market';
}

/* ------------------------------------------------------------------ *
 * The season summary, in words
 * ------------------------------------------------------------------ */

export interface SummaryFacts {
  marketName: string;
  rangeLabel: string;
  vendorsListed: number;
  vendorsReporting: number;
  marketDays: number;
  reportedSalesCents: number;
  snapIssuedCents: number;
  snapRedeemedCents: number;
  matchIssuedCents: number;
  vendorSnapCents: number;
  boothShoppers: number;
  applicationsReceived: number;
}

/**
 * A short paragraph an organizer can paste into a grant or board report.
 * Only says what the records support: a sentence with nothing behind it is
 * left out.
 */
export function summarySentences(facts: SummaryFacts): string[] {
  const sentences: string[] = [];
  sentences.push(`${facts.marketName} has ${plural(facts.vendorsListed, 'vendor', 'vendors')} listed.`);
  if (facts.reportedSalesCents > 0) {
    sentences.push(
      `For ${facts.rangeLabel}, ${plural(facts.vendorsReporting, 'vendor', 'vendors')} reported ${formatMoney(facts.reportedSalesCents)} in sales across ${plural(facts.marketDays, 'market day', 'market days')}.`,
    );
  } else if (facts.marketDays > 0) {
    sentences.push(`For ${facts.rangeLabel}, there are records for ${plural(facts.marketDays, 'market day', 'market days')}.`);
  }
  if (facts.snapIssuedCents > 0 || facts.matchIssuedCents > 0) {
    const handed = [
      facts.snapIssuedCents > 0 ? `${formatMoney(facts.snapIssuedCents)} in SNAP/EBT` : null,
      facts.matchIssuedCents > 0 ? `${formatMoney(facts.matchIssuedCents)} in matching dollars` : null,
    ].filter(Boolean);
    sentences.push(`The market booth handed out ${handed.join(' and ')}${facts.boothShoppers > 0 ? ` to ${plural(facts.boothShoppers, 'shopper visit', 'shopper visits')}` : ''}.`);
  }
  if (facts.snapRedeemedCents > 0) sentences.push(`Vendors redeemed ${formatMoney(facts.snapRedeemedCents)} in SNAP/EBT.`);
  else if (facts.vendorSnapCents > 0) sentences.push(`Vendors reported ${formatMoney(facts.vendorSnapCents)} in SNAP/EBT sales.`);
  if (facts.applicationsReceived > 0) sentences.push(`${plural(facts.applicationsReceived, 'vendor', 'vendors')} applied in this period.`);
  return sentences;
}
