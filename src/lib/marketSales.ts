/**
 * Sales reporting, the SNAP and token log and the organizer's reports:
 * the database side. Record keeping only, no money moves through the site.
 *
 * Privacy is enforced here, not in the pages. A vendor's sales are read in
 * exactly two ways: by vendor id taken from the signed-in account (never
 * from the request), or by market id after the vendor desk confirms the
 * account manages that market. There is no public read and no read by
 * another vendor. `src/lib/marketSales.db.test.ts` checks this against a
 * real database.
 */
import 'server-only';
import { marketToday } from './marketClock';
import { inCurrentSeason } from './seasonsSql';
import { approvedSeasonDates } from './seasonOffer';
import { and, asc, desc, eq, gte, inArray, lte } from 'drizzle-orm';
import { dbSchema, getDb } from '@/db';
import type { SessionUser } from './organizer';
import { canReviewApplications } from './applicationAccess';
import { getVendorForUser, deskVendor, marketVendorDesk, type DeskApplication } from './vendors';
import { readVendorDraft, readVendorProfile } from './vendorProfile';
import { toCsv, attendanceLabel } from './vendorRules';
import type { DayRange } from './offeringDays';
import { PRODUCT_LABELS } from '@/components/organizer/editor/labels';
import { absoluteUrl } from './site';
import { zipStore } from './zipStore';
import {
  ALL_TIME_FROM,
  SPLIT_LABELS,
  TOKEN_KINDS,
  TOKEN_LABELS,
  applicationsByMonth,
  fileSlug,
  inRange,
  isTokenKind,
  ledgerInRange,
  moneyCell,
  monthLabel,
  parseSalesEntry,
  parseTokenDay,
  readSalesSettings,
  redemptionsByVendor,
  salesByCategory,
  salesByDay,
  salesByVendor,
  salesSettingsSchema,
  salesTotals,
  tokenLedger,
  type ApplicationPoint,
  type CategorySales,
  type DaySales,
  type FieldError,
  type LedgerSummary,
  type ReportRange,
  type SaleRow,
  type SalesSettings,
  type SalesTotals,
  type TokenIssue,
  type TokenRedemption,
  type VendorRedemptions,
  type VendorSales,
} from './salesRules';

const { user: userTable, vendors, vendorApplications, marketSalesSettings, vendorSalesReports, marketTokenIssues, marketTokenRedemptions } = dbSchema;

/** The few facts about a market this module needs. */
export type SalesMarket = { id: string; slug: string; name: string } & Parameters<typeof marketToday>[0];

export type SalesActionResult = { ok: true; message?: string } | { ok: false; error: string; fieldErrors?: FieldError[] };

export type SalesReportRow = typeof vendorSalesReports.$inferSelect;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const NOT_YOURS: SalesActionResult = { ok: false, error: 'You do not manage this market.' };

function vendorName(vendor: { name: string; profile: unknown; proposed: unknown }): string {
  return readVendorProfile(vendor.profile)?.name || readVendorDraft(vendor.proposed).name || vendor.name || 'Unnamed vendor';
}

function vendorCategory(vendor: { profile: unknown; proposed: unknown }): string | null {
  const profile = readVendorProfile(vendor.profile) ?? readVendorDraft(vendor.proposed);
  return profile.products[0] ?? null;
}

/* ------------------------------------------------------------------ *
 * Settings
 * ------------------------------------------------------------------ */

export async function getSalesSettings(marketId: string): Promise<SalesSettings> {
  const [row] = await getDb().select().from(marketSalesSettings).where(eq(marketSalesSettings.marketId, marketId)).limit(1);
  return readSalesSettings(row);
}

export async function salesSettingsFor(marketIds: readonly string[]): Promise<Map<string, SalesSettings>> {
  if (marketIds.length === 0) return new Map();
  const rows = await getDb().select().from(marketSalesSettings).where(inArray(marketSalesSettings.marketId, [...marketIds]));
  return new Map(rows.map((row) => [row.marketId, readSalesSettings(row)]));
}

export async function saveSalesSettings(user: SessionUser, market: SalesMarket, input: unknown): Promise<SalesActionResult> {
  if (!user.emailVerified || !(await canReviewApplications(user, market.id))) return NOT_YOURS;
  const parsed = salesSettingsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'We could not read those settings. Reload the page and try again.' };
  const values = { enabled: parsed.data.enabled, splits: parsed.data.splits, updatedBy: user.id, updatedAt: new Date() };
  await getDb()
    .insert(marketSalesSettings)
    .values({ marketId: market.id, ...values })
    .onConflictDoUpdate({ target: marketSalesSettings.marketId, set: values });
  return { ok: true, message: parsed.data.enabled ? 'Saved. Vendors see the new form right away.' : 'Sales reporting is off. Vendors are no longer asked.' };
}

/* ------------------------------------------------------------------ *
 * The vendor's own sales
 * ------------------------------------------------------------------ */

/**
 * Every entry of the vendor behind this account (or the one an admin is
 * previewing), newest first. The vendor id comes from the session, so there
 * is no way to ask for someone else's.
 */
export async function ownSalesReports(user: SessionUser): Promise<SalesReportRow[]> {
  const vendor = await deskVendor(user);
  if (!vendor) return [];
  return getDb().select().from(vendorSalesReports).where(eq(vendorSalesReports.vendorId, vendor.id)).orderBy(desc(vendorSalesReports.day));
}

/** Is this vendor listed (approved) at the market right now? */
async function approvedAt(vendorId: string, marketId: string, day: string): Promise<boolean> {
  const rows = await getDb()
    .select({ decisions: vendorApplications.decisions })
    .from(vendorApplications)
    .where(and(eq(vendorApplications.vendorId, vendorId), eq(vendorApplications.marketId, marketId), eq(vendorApplications.status, 'approved'), inCurrentSeason()))
    .limit(1);
  return rows.some(row => approvedSeasonDates(row.decisions)?.includes(day) ?? true);
}

async function upsertReport(
  vendorId: string,
  marketId: string,
  entry: Extract<ReturnType<typeof parseSalesEntry>, { ok: true }>['entry'],
  by: { userId: string; source: 'vendor' | 'organizer' },
) {
  const values = {
    absent: entry.absent,
    totalCents: entry.totalCents,
    cashCents: entry.splits.cash,
    cardCents: entry.splits.card,
    snapCents: entry.splits.snap,
    tokenCents: entry.splits.tokens,
    incentiveCents: entry.splits.incentives,
    note: entry.note,
    source: by.source,
    enteredBy: by.userId,
    updatedAt: new Date(),
  };
  await getDb()
    .insert(vendorSalesReports)
    .values({ vendorId, marketId, day: entry.day, ...values })
    .onConflictDoUpdate({ target: [vendorSalesReports.vendorId, vendorSalesReports.marketId, vendorSalesReports.day], set: values });
}

/**
 * A vendor adds or fixes their sales for one market day. One entry per
 * vendor, market and day: sending the same day again replaces it.
 */
export async function saveSalesReport(user: SessionUser, market: SalesMarket, input: unknown, today: DayRange = marketToday(market)): Promise<SalesActionResult> {
  const vendor = await getVendorForUser(user.id);
  if (!vendor) return { ok: false, error: 'Set up your vendor page first.' };
  const settings = await getSalesSettings(market.id);
  if (!settings.enabled) return { ok: false, error: `${market.name} is not collecting sales reports right now.` };
  const parsed = parseSalesEntry(input, today);
  if (!parsed.ok) return { ok: false, error: parsed.errors[0]?.message ?? 'Check the form and try again.', fieldErrors: parsed.errors };
  if (!(await approvedAt(vendor.id, market.id, parsed.entry.day))) return { ok: false, error: 'Sales can only be recorded for approved vendors on their market dates.' };
  await upsertReport(vendor.id, market.id, parsed.entry, { userId: user.id, source: 'vendor' });
  return { ok: true, message: parsed.entry.absent ? 'Got it. We will not ask about that day again.' : 'Saved. Thank you.' };
}

/** A vendor removes one of their own entries. An id from anyone else's entry matches nothing. */
export async function deleteSalesReport(user: SessionUser, reportId: string): Promise<SalesActionResult> {
  const vendor = await getVendorForUser(user.id);
  if (!vendor || !UUID.test(String(reportId))) return { ok: false, error: 'We could not find that entry.' };
  const removed = await getDb()
    .delete(vendorSalesReports)
    .where(and(eq(vendorSalesReports.id, reportId), eq(vendorSalesReports.vendorId, vendor.id)))
    .returning({ id: vendorSalesReports.id });
  return removed.length ? { ok: true, message: 'Entry removed.' } : { ok: false, error: 'We could not find that entry.' };
}

/**
 * A manager types in a vendor's paper slip. Only for vendors listed at this
 * market, and only by someone who manages it.
 */
export async function saveSalesForVendor(
  user: SessionUser,
  market: SalesMarket,
  vendorId: string,
  input: unknown,
  today: DayRange = marketToday(market),
): Promise<SalesActionResult> {
  if (!user.emailVerified || !(await canReviewApplications(user, market.id))) return NOT_YOURS;
  const parsed = parseSalesEntry(input, today);
  if (!parsed.ok) return { ok: false, error: parsed.errors[0]?.message ?? 'Check the form and try again.', fieldErrors: parsed.errors };
  if (!UUID.test(String(vendorId)) || !(await approvedAt(vendorId, market.id, parsed.entry.day))) return { ok: false, error: 'Sales can only be recorded for approved vendors on their market dates.' };
  await upsertReport(vendorId, market.id, parsed.entry, { userId: user.id, source: 'organizer' });
  return { ok: true, message: 'Saved.' };
}

/* ------------------------------------------------------------------ *
 * The market's sales, for its managers
 * ------------------------------------------------------------------ */

/**
 * Every vendor's entries at one market in a range. Null (nothing at all)
 * unless the account manages this market.
 */
export async function marketSalesRows(user: SessionUser, market: SalesMarket, range: Pick<ReportRange, 'from' | 'to'>): Promise<SaleRow[] | null> {
  if (!user.emailVerified || !(await canReviewApplications(user, market.id))) return null;
  const rows = await getDb()
    .select({ report: vendorSalesReports, vendor: { name: vendors.name, profile: vendors.profile, proposed: vendors.proposed } })
    .from(vendorSalesReports)
    .innerJoin(vendors, eq(vendors.id, vendorSalesReports.vendorId))
    .where(and(eq(vendorSalesReports.marketId, market.id), gte(vendorSalesReports.day, range.from), lte(vendorSalesReports.day, range.to)))
    .orderBy(asc(vendorSalesReports.day));
  return rows.map(({ report, vendor }) => ({
    vendorId: report.vendorId,
    vendorName: vendorName(vendor),
    category: vendorCategory(vendor),
    day: report.day,
    absent: report.absent,
    totalCents: report.totalCents,
    cashCents: report.cashCents,
    cardCents: report.cardCents,
    snapCents: report.snapCents,
    tokenCents: report.tokenCents,
    incentiveCents: report.incentiveCents,
    note: report.note,
    source: report.source,
  }));
}

/* ------------------------------------------------------------------ *
 * The SNAP and token log
 * ------------------------------------------------------------------ */

async function tokenRows(marketId: string): Promise<{ issues: TokenIssue[]; redemptions: TokenRedemption[] }> {
  const db = getDb();
  const [issues, redemptions] = await Promise.all([
    db.select().from(marketTokenIssues).where(eq(marketTokenIssues.marketId, marketId)).orderBy(asc(marketTokenIssues.day)),
    db.select().from(marketTokenRedemptions).where(eq(marketTokenRedemptions.marketId, marketId)).orderBy(asc(marketTokenRedemptions.day)),
  ]);
  return {
    issues: issues.flatMap((row) => (isTokenKind(row.kind) ? [{ day: row.day, kind: row.kind, issuedCents: row.issuedCents, transactions: row.transactions }] : [])),
    redemptions: redemptions.flatMap((row) =>
      isTokenKind(row.kind) ? [{ day: row.day, kind: row.kind, vendorId: row.vendorId, vendorName: row.vendorName, redeemedCents: row.redeemedCents }] : [],
    ),
  };
}

export interface TokenDayView {
  day: string;
  issues: TokenIssue[];
  redemptions: TokenRedemption[];
  /** Vendors to offer a line for: listed vendors, then names used before. */
  vendors: { vendorId: string | null; vendorName: string }[];
  /** Tokens out with shoppers before this day. */
  openingCents: number;
}

/** One market day of the booth log, ready for the form. Null unless the account manages the market. */
export async function tokenDay(user: SessionUser, market: SalesMarket, day: string, listed: readonly { vendorId: string; vendorName: string }[]): Promise<TokenDayView | null> {
  if (!user.emailVerified || !(await canReviewApplications(user, market.id))) return null;
  const all = await tokenRows(market.id);
  const ledger = tokenLedger(all.issues, all.redemptions);
  const known = new Map<string, { vendorId: string | null; vendorName: string }>();
  for (const vendor of listed) known.set(`id:${vendor.vendorId}`, vendor);
  for (const row of all.redemptions) {
    const key = row.vendorId ? `id:${row.vendorId}` : `name:${row.vendorName.toLowerCase()}`;
    if (!known.has(key)) known.set(key, { vendorId: row.vendorId, vendorName: row.vendorName });
  }
  return {
    day,
    issues: all.issues.filter((row) => row.day === day),
    redemptions: all.redemptions.filter((row) => row.day === day),
    vendors: [...known.values()],
    openingCents: ledger.filter((entry) => entry.day < day).at(-1)?.balanceCents ?? 0,
  };
}

/**
 * Saves one market day of the booth log, replacing what was there. The
 * delete and the inserts go in one batch, which neon-http runs as a single
 * transaction.
 */
export async function saveTokenDay(user: SessionUser, market: SalesMarket, input: unknown, today: DayRange = marketToday(market)): Promise<SalesActionResult> {
  if (!user.emailVerified || !(await canReviewApplications(user, market.id))) return NOT_YOURS;
  const parsed = parseTokenDay(input, today);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const { day, issues, redemptions } = parsed.value;
  const db = getDb();

  // A vendor id only sticks when that vendor has applied to this market; otherwise the line is kept by name.
  const ids = [...new Set(redemptions.flatMap((row) => (row.vendorId ? [row.vendorId] : [])))];
  const known = ids.length
    ? new Set(
        (
          await db
            .select({ vendorId: vendorApplications.vendorId })
            .from(vendorApplications)
            .where(and(eq(vendorApplications.marketId, market.id), inArray(vendorApplications.vendorId, ids)))
        ).map((row) => row.vendorId),
      )
    : new Set<string>();

  const now = new Date();
  const statements = [
    db.delete(marketTokenIssues).where(and(eq(marketTokenIssues.marketId, market.id), eq(marketTokenIssues.day, day))),
    db.delete(marketTokenRedemptions).where(and(eq(marketTokenRedemptions.marketId, market.id), eq(marketTokenRedemptions.day, day))),
    ...(issues.length
      ? [
          db.insert(marketTokenIssues).values(
            issues.map((row) => ({ marketId: market.id, day, kind: row.kind, issuedCents: row.issuedCents, transactions: row.transactions, updatedBy: user.id, updatedAt: now })),
          ),
        ]
      : []),
    ...(redemptions.length
      ? [
          db.insert(marketTokenRedemptions).values(
            redemptions.map((row) => ({
              marketId: market.id,
              day,
              kind: row.kind,
              vendorId: row.vendorId && known.has(row.vendorId) ? row.vendorId : null,
              vendorName: row.vendorName,
              redeemedCents: row.redeemedCents,
              updatedBy: user.id,
              updatedAt: now,
            })),
          ),
        ]
      : []),
  ];
  await db.batch(statements as unknown as Parameters<typeof db.batch>[0]);
  return { ok: true, message: issues.length || redemptions.length ? 'Saved.' : 'That day is cleared.' };
}

/* ------------------------------------------------------------------ *
 * Reports
 * ------------------------------------------------------------------ */

export interface RosterRow {
  applicationId: string;
  vendorId: string;
  name: string;
  status: DeskApplication['status'];
  products: string[];
  days: string[];
  stallNote: string | null;
  email: string;
  phone: string;
  publicEmail: string;
  website: string;
  page: string;
  appliedOn: string;
  decidedOn: string;
}

export interface MarketReports {
  range: ReportRange;
  settings: SalesSettings;
  roster: RosterRow[];
  applications: { rows: { day: string; status: string; name: string }[]; byMonth: ApplicationPoint[] };
  sales: { rows: SaleRow[]; totals: SalesTotals; byDay: DaySales[]; byVendor: VendorSales[]; byCategory: CategorySales[] };
  tokens: { summary: LedgerSummary; byVendor: VendorRedemptions[]; redemptions: TokenRedemption[]; issues: TokenIssue[] };
  summary: {
    vendorsListed: number;
    vendorsReporting: number;
    marketDays: number;
    reportedSalesCents: number;
    snapRedeemedCents: number;
    snapIssuedCents: number;
    matchIssuedCents: number;
    vendorSnapCents: number;
    applicationsReceived: number;
  };
}

const isoDate = (value: Date | null) => (value ? value.toISOString().slice(0, 10) : '');

async function rosterFor(applications: readonly DeskApplication[]): Promise<RosterRow[]> {
  const ids = [...new Set(applications.map((row) => row.vendor.id))];
  const contacts = ids.length
    ? await getDb()
        .select({ id: vendors.id, profile: vendors.profile, proposed: vendors.proposed, email: userTable.email })
        .from(vendors)
        .innerJoin(userTable, eq(userTable.id, vendors.userId))
        .where(inArray(vendors.id, ids))
    : [];
  const byId = new Map(contacts.map((row) => [row.id, row]));
  const order = { approved: 0, pending: 1, waitlisted: 2, denied: 3, withdrawn: 4 } as const;
  return applications
    .map((application): RosterRow => {
      const contact = byId.get(application.vendor.id);
      const profile = contact ? (readVendorProfile(contact.profile) ?? readVendorDraft(contact.proposed)) : null;
      return {
        applicationId: application.id,
        vendorId: application.vendor.id,
        name: application.vendor.name,
        status: application.status,
        products: application.vendor.products,
        days: application.days,
        stallNote: application.stallNote,
        email: contact?.email ?? '',
        phone: profile?.phone ?? '',
        publicEmail: profile?.email ?? '',
        website: profile?.website ?? '',
        page: application.vendor.live ? absoluteUrl(`/vendors/${application.vendor.slug}`) : '',
        appliedOn: isoDate(application.createdAt),
        decidedOn: isoDate(application.decidedAt),
      };
    })
    .sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name));
}

/**
 * Everything the reports screen shows for one market and range. Null unless
 * the account manages the market. Applications follow the vendor desk's own
 * rule: an organizer only sees vendors whose page has been approved.
 */
export async function marketReports(user: SessionUser, market: SalesMarket & Parameters<typeof marketVendorDesk>[1], range: ReportRange): Promise<MarketReports | null> {
  if (!user.emailVerified || !(await canReviewApplications(user, market.id))) return null;
  const [desk, salesRows, settings, tokens] = await Promise.all([
    marketVendorDesk(user, market),
    marketSalesRows(user, market, range),
    getSalesSettings(market.id),
    tokenRows(market.id),
  ]);
  if (!desk || !salesRows) return null;

  const roster = await rosterFor(desk.applications);
  const applicationRows = desk.applications
    .map((row) => ({ day: isoDate(row.createdAt), status: row.status, name: row.vendor.name }))
    .filter((row) => inRange(row.day, range));
  const ledger = ledgerInRange(tokenLedger(tokens.issues, tokens.redemptions), range);
  const redemptions = tokens.redemptions.filter((row) => inRange(row.day, range));
  const issues = tokens.issues.filter((row) => inRange(row.day, range));
  const totals = salesTotals(salesRows);
  const byDay = salesByDay(salesRows);
  const byVendor = salesByVendor(salesRows);
  const marketDays = new Set([...byDay.map((row) => row.day), ...ledger.days.map((row) => row.day)]);

  return {
    range,
    settings,
    roster,
    applications: { rows: applicationRows, byMonth: applicationsByMonth(applicationRows) },
    sales: { rows: salesRows, totals, byDay, byVendor, byCategory: salesByCategory(salesRows) },
    tokens: { summary: ledger, byVendor: redemptionsByVendor(redemptions), redemptions, issues },
    summary: {
      vendorsListed: roster.filter((row) => row.status === 'approved').length,
      vendorsReporting: byVendor.length,
      marketDays: marketDays.size,
      reportedSalesCents: totals.totalCents,
      snapRedeemedCents: ledger.redeemed.snap,
      snapIssuedCents: ledger.issued.snap,
      matchIssuedCents: ledger.issued.match,
      vendorSnapCents: totals.snapCents,
      applicationsReceived: applicationRows.length,
    },
  };
}

/* ------------------------------------------------------------------ *
 * CSV
 * ------------------------------------------------------------------ */

export const CSV_TABLES = [
  'summary',
  'roster',
  'applications',
  'sales',
  'sales-by-day',
  'sales-by-vendor',
  'sales-by-category',
  'tokens-by-day',
  'tokens-issued',
  'tokens-redeemed',
  'tokens-by-vendor',
] as const;
export type CsvTable = (typeof CSV_TABLES)[number];

export function isCsvTable(value: unknown): value is CsvTable {
  return (CSV_TABLES as readonly unknown[]).includes(value);
}

const STATUS_LABELS: Record<string, string> = { approved: 'Listed', pending: 'Waiting', waitlisted: 'Wait-list', denied: 'Not approved', withdrawn: 'Withdrawn' };

function categoryLabel(code: string | null): string {
  return code ? (PRODUCT_LABELS[code as keyof typeof PRODUCT_LABELS] ?? code) : 'No category';
}

type Cell = string | number | null | undefined;

/** One report table as rows of cells, header first. `toCsv` guards every cell against spreadsheet formulas. */
export function reportTable(reports: MarketReports, table: CsvTable, market: SalesMarket): Cell[][] {
  const { sales, tokens, summary, range } = reports;
  switch (table) {
    case 'summary':
      return [
        ['Market', market.name],
        ['From', range.from === ALL_TIME_FROM ? 'The start' : range.from],
        ['To', range.to],
        ['Vendors listed', summary.vendorsListed],
        ['Vendors who reported sales', summary.vendorsReporting],
        ['Market days with records', summary.marketDays],
        ['Total reported sales', moneyCell(summary.reportedSalesCents)],
        ['SNAP/EBT handed out at the booth', moneyCell(summary.snapIssuedCents)],
        ['SNAP/EBT redeemed by vendors', moneyCell(summary.snapRedeemedCents)],
        ['Matching dollars handed out', moneyCell(summary.matchIssuedCents)],
        ['SNAP/EBT sales reported by vendors', moneyCell(summary.vendorSnapCents)],
        ['Booth shoppers', tokens.summary.transactions],
        ['Applications received', summary.applicationsReceived],
      ];
    case 'roster':
      return [
        ['Vendor', 'Status', 'Products', 'Days', 'Stall note', 'Account email', 'Phone', 'Public email', 'Website', 'Vendor page', 'Applied', 'Decided'],
        ...reports.roster.map((row) => [
          row.name,
          STATUS_LABELS[row.status] ?? row.status,
          row.products.map(categoryLabel).join('; '),
          attendanceLabel(row.days),
          row.stallNote,
          row.email,
          row.phone,
          row.publicEmail,
          row.website,
          row.page,
          row.appliedOn,
          row.decidedOn,
        ]),
      ];
    case 'applications':
      return [['Applied', 'Vendor', 'Status'], ...reports.applications.rows.map((row) => [row.day, row.name, STATUS_LABELS[row.status] ?? row.status])];
    case 'sales':
      return [
        ['Market day', 'Vendor', 'Main category', 'Was there', 'Total', ...Object.values(SPLIT_LABELS), 'Note', 'Entered by'],
        ...sales.rows.map((row) => [
          row.day,
          row.vendorName,
          categoryLabel(row.category),
          row.absent ? 'no' : 'yes',
          row.absent ? '' : moneyCell(row.totalCents),
          moneyCell(row.cashCents),
          moneyCell(row.cardCents),
          moneyCell(row.snapCents),
          moneyCell(row.tokenCents),
          moneyCell(row.incentiveCents),
          row.note,
          row.source === 'organizer' ? 'market' : 'vendor',
        ]),
      ];
    case 'sales-by-day':
      return [
        ['Market day', 'Vendors reporting', 'Total', ...Object.values(SPLIT_LABELS)],
        ...sales.byDay.map((row) => [
          row.day,
          row.vendors,
          moneyCell(row.totalCents),
          moneyCell(row.cashCents),
          moneyCell(row.cardCents),
          moneyCell(row.snapCents),
          moneyCell(row.tokenCents),
          moneyCell(row.incentiveCents),
        ]),
      ];
    case 'sales-by-vendor':
      return [
        ['Vendor', 'Main category', 'Market days', 'Total', 'Average per day', ...Object.values(SPLIT_LABELS)],
        ...sales.byVendor.map((row) => [
          row.vendorName,
          categoryLabel(row.category),
          row.days,
          moneyCell(row.totalCents),
          moneyCell(row.averageCents),
          moneyCell(row.cashCents),
          moneyCell(row.cardCents),
          moneyCell(row.snapCents),
          moneyCell(row.tokenCents),
          moneyCell(row.incentiveCents),
        ]),
      ];
    case 'sales-by-category':
      return [['Main category', 'Vendors', 'Total'], ...sales.byCategory.map((row) => [categoryLabel(row.category), row.vendors, moneyCell(row.totalCents)])];
    case 'tokens-by-day':
      return [
        ['Market day', ...TOKEN_KINDS.map((kind) => `${TOKEN_LABELS[kind]} handed out`), ...TOKEN_KINDS.map((kind) => `${TOKEN_LABELS[kind]} redeemed`), 'Booth shoppers', 'Balance still out'],
        ...tokens.summary.days.map((row) => [
          row.day,
          ...TOKEN_KINDS.map((kind) => moneyCell(row.issued[kind])),
          ...TOKEN_KINDS.map((kind) => moneyCell(row.redeemed[kind])),
          row.transactions,
          moneyCell(row.balanceCents),
        ]),
      ];
    case 'tokens-issued':
      return [['Market day', 'Kind', 'Handed out', 'Shoppers'], ...tokens.issues.map((row) => [row.day, TOKEN_LABELS[row.kind], moneyCell(row.issuedCents), row.transactions])];
    case 'tokens-redeemed':
      return [['Market day', 'Vendor', 'Kind', 'Redeemed'], ...tokens.redemptions.map((row) => [row.day, row.vendorName, TOKEN_LABELS[row.kind], moneyCell(row.redeemedCents)])];
    case 'tokens-by-vendor':
      return [
        ['Vendor', ...TOKEN_KINDS.map((kind) => `${TOKEN_LABELS[kind]} redeemed`), 'Total redeemed'],
        ...tokens.byVendor.map((row) => [row.vendorName, ...TOKEN_KINDS.map((kind) => moneyCell(row.redeemed[kind])), moneyCell(row.redeemedCents)]),
      ];
  }
}

/** One table as a CSV download. Null unless the account manages the market. */
export async function marketCsv(
  user: SessionUser,
  market: SalesMarket & Parameters<typeof marketVendorDesk>[1],
  table: CsvTable,
  range: ReportRange,
): Promise<{ filename: string; csv: string } | null> {
  const reports = await marketReports(user, market, range);
  if (!reports) return null;
  return { filename: `${fileSlug(market.name)}-${table}-${range.from === ALL_TIME_FROM ? 'all' : range.from}-to-${range.to}.csv`, csv: toCsv(reportTable(reports, table, market)) };
}

/** Every table for all time, as one zip of CSV files. Null unless the account manages the market. */
export async function marketExportZip(
  user: SessionUser,
  market: SalesMarket & Parameters<typeof marketVendorDesk>[1],
  today: string,
): Promise<{ filename: string; zip: Uint8Array } | null> {
  const range: ReportRange = { preset: 'all', from: ALL_TIME_FROM, to: today, label: 'All time' };
  const reports = await marketReports(user, market, range);
  if (!reports) return null;
  const readme = [
    `${market.name}: everything in your Farmer Markets reports, exported ${today}.`,
    '',
    'One CSV file per table. Open them in any spreadsheet.',
    'Amounts are US dollars. Days are YYYY-MM-DD.',
    'Vendor sales are private to each vendor and to you as the market. Please keep these files safe.',
    '',
    ...reports.applications.byMonth.length ? [`Applications by month: ${reports.applications.byMonth.map((row) => `${monthLabel(row.month)} ${row.received}`).join(', ')}.`] : [],
  ].join('\r\n');
  const files = [
    { name: 'README.txt', data: readme },
    ...CSV_TABLES.map((table) => ({ name: `${table}.csv`, data: toCsv(reportTable(reports, table, market)) })),
  ];
  return { filename: `${fileSlug(market.name)}-export-${today}.zip`, zip: zipStore(files, new Date()) };
}

/* ------------------------------------------------------------------ *
 * A manager looking at one vendor's entries (to type in a paper slip)
 * ------------------------------------------------------------------ */

/** One vendor's entries at this market, newest first. Null unless the account manages the market. */
export async function vendorSalesAtMarket(user: SessionUser, market: SalesMarket, vendorId: string): Promise<SalesReportRow[] | null> {
  if (!user.emailVerified || !(await canReviewApplications(user, market.id))) return null;
  if (!UUID.test(String(vendorId))) return [];
  return getDb()
    .select()
    .from(vendorSalesReports)
    .where(and(eq(vendorSalesReports.marketId, market.id), eq(vendorSalesReports.vendorId, vendorId)))
    .orderBy(desc(vendorSalesReports.day));
}
