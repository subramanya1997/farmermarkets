/**
 * Stalls: an organizer's layout, who stands where (a weekly default plus
 * one-day changes), and market-day attendance (what vendors said ahead of
 * time, what the organizer saw on the day).
 *
 * Who may do what:
 * - A market's managers (and admins) edit the layout, the stall plan and the
 *   check-in list. Every write re-checks `canManageMarket`.
 * - A vendor says "coming" or "not coming" for a market that approved them,
 *   and reads their own stall. Rows load by vendor AND market.
 * - The public stall map (`publicStallMap`) only ever names vendors whose
 *   profile is live and who are approved at the market.
 *
 * The neon-http driver has no interactive transactions, so a write that
 * replaces several rows goes through `db.batch`, which runs as one
 * transaction on the server.
 */
import 'server-only';
import { marketToday, marketTimezone } from './marketClock';
import { and, between, eq, gte, isNotNull, isNull, notInArray, or, sql } from 'drizzle-orm';
import { dbSchema, getDb } from '@/db';
import type { FarmerMarket } from '@/app/api/markets/data';
import { PRODUCT_LABELS } from '@/components/organizer/editor/labels';
import { canReviewApplications } from './applicationAccess';
import { getMarketsByIds, revalidateMarket, type ActionResult, type SessionUser } from './organizer';
import { addDays, isoDay, weekdayOf } from './offeringDays';
import { marketWeekdays } from './seo';
import {
  WEEKDAY_CODES,
  activeAssignments,
  allowedOn,
  rosterDays,
  hereToday,
  cleanPlan,
  dayChanges,
  defaultPlan,
  expectedOn,
  flatStalls,
  layoutOnMap,
  marketWeekdayCodes,
  readCheckIn,
  readVendorSaid,
  resolveDay,
  stallCount,
  stallOfVendor,
  type AssignmentRecord,
  type AttendanceRecord,
  type CheckIn,
  type FlatStall,
  type StallLayout,
  type StallPlan,
  type VendorSaid,
  type WeekdayCode,
} from './stallRules';
import { readStallLayout, stallLayoutSchema } from './stallLayoutSchema';
import { deskVendor } from './vendors';
import { marketAccess } from './marketAccess';
import { approvedSeasonDates, marketDay } from './seasonOffer';
import { inCurrentSeason } from './seasonsSql';
import { readDays, readVendorDraft, readVendorProfile } from './vendorProfile';
import { resolveMarketId } from './vendorRules';
import mergedMarkets from '../../data/overrides/merged-markets.json';

const { vendors, vendorApplications, marketSeasons, marketStallLayouts, stallAssignments, marketAttendance } = dbSchema;

const MERGES: { id: string; into: string }[] = mergedMarkets.merges.map(({ id, into }) => ({ id: String(id), into: String(into) }));

/** How far back the organizer's log and tallies reach. */
export const ATTENDANCE_LOG_DAYS = 120;
/** How far ahead a vendor may answer for. */
const VENDOR_DAYS_AHEAD = 60;

const NOT_ALLOWED: ActionResult = { ok: false, error: 'You do not manage this market.' };

function productLabels(codes: readonly string[]): string[] {
  return codes.map((code) => PRODUCT_LABELS[code as keyof typeof PRODUCT_LABELS] ?? code);
}

/* ------------------------------------------------------------------ *
 * Reads shared by every screen
 * ------------------------------------------------------------------ */

export async function getStallLayout(marketId: string): Promise<StallLayout> {
  const [row] = await getDb().select({ layout: marketStallLayouts.layout }).from(marketStallLayouts).where(eq(marketStallLayouts.marketId, marketId)).limit(1);
  return readStallLayout(row?.layout);
}

/** Every default, and the one-day changes from `since` on. */
async function assignmentRecords(marketId: string, since: string): Promise<AssignmentRecord[]> {
  const rows = await getDb()
    .select({ stallId: stallAssignments.stallId, vendorId: stallAssignments.vendorId, weekday: stallAssignments.weekday, day: stallAssignments.day })
    .from(stallAssignments)
    .where(and(eq(stallAssignments.marketId, marketId), or(isNotNull(stallAssignments.weekday), gte(stallAssignments.day, since))));
  return rows;
}

async function attendanceRecords(marketId: string, since: string, vendorId?: string): Promise<AttendanceRecord[]> {
  const rows = await getDb()
    .select({
      vendorId: marketAttendance.vendorId,
      day: marketAttendance.day,
      vendorStatus: marketAttendance.vendorStatus,
      vendorNote: marketAttendance.vendorNote,
      checkIn: marketAttendance.checkIn,
    })
    .from(marketAttendance)
    .where(
      and(eq(marketAttendance.marketId, marketId), gte(marketAttendance.day, since), vendorId ? eq(marketAttendance.vendorId, vendorId) : undefined),
    );
  return rows.map((row) => ({ ...row, vendorStatus: readVendorSaid(row.vendorStatus), checkIn: readCheckIn(row.checkIn) }));
}

interface ApprovedVendor {
  id: string;
  slug: string;
  name: string;
  /** A live profile that is not taken down: the vendor has a public page. */
  live: boolean;
  products: string[];
  items: string[];
  cover?: { url: string; alt?: string };
  days: string[];
  approvedDates: string[] | null;
  lead: string | null;
}

/**
 * Vendors approved for the market's current season, by name. One entry per
 * vendor even if more than one row matches: the days are added together.
 */
async function approvedVendors(marketId: string): Promise<ApprovedVendor[]> {
  const rows = await getDb()
    .select({
      business: vendorApplications.business,
      days: vendorApplications.days,
      decisions: vendorApplications.decisions,
      lead: sql<string | null>`${vendorApplications.submission} #>> '{request,lead}'`,
      vendor: vendors,
    })
    .from(vendorApplications)
    .innerJoin(vendors, eq(vendors.id, vendorApplications.vendorId))
    .where(and(eq(vendorApplications.marketId, marketId), eq(vendorApplications.status, 'approved'), inCurrentSeason(), isNull(vendors.suspendedAt)));
  const byId = new Map<string, ApprovedVendor & { anyDay: boolean }>();
  for (const { days: stored, vendor, decisions, lead, business } of rows) {
    const approvedDates = approvedSeasonDates(decisions);
    const days = approvedDates === null ? readDays(stored) : [];
    const known = byId.get(vendor.id);
    // An explicit season takes precedence over any old row with a null season.
    if (known && known.approvedDates !== null) continue;
    if (known && approvedDates === null) {
      known.anyDay ||= days.length === 0;
      known.days = [...new Set([...known.days, ...days])];
      continue;
    }
    const profile = readVendorProfile(vendor.profile) ?? business ?? readVendorDraft(vendor.proposed);
    const cover = profile.photos[0];
    const isApproved = (name: string) => !decisions || decisions.products[name] === 'approved';
    const products = productLabels(profile.products);
    byId.set(vendor.id, {
      id: vendor.id,
      slug: vendor.slug,
      name: profile.name || vendor.name || 'Unnamed vendor',
      live: vendor.profile !== null && vendor.suspendedAt === null,
      products: products.filter((name, i) => isApproved(name) || isApproved(profile.products[i])),
      items: profile.items.filter(isApproved),
      approvedDates,
      lead,
      cover: cover ? { url: cover.url, alt: cover.alt } : undefined,
      days,
      anyDay: days.length === 0,
    });
  }
  return [...byId.values()]
    // An application that names no days means every market day.
    .map(({ anyDay, ...vendor }) => ({ ...vendor, days: anyDay ? [] : vendor.days }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function weekdaysOfMarket(market: FarmerMarket, records: readonly AssignmentRecord[], vendorDays: readonly (readonly string[])[]): WeekdayCode[] {
  return marketWeekdayCodes(
    marketWeekdays(market),
    records.map((record) => record.weekday),
    vendorDays,
  );
}

/* ------------------------------------------------------------------ *
 * The organizer's stall desk
 * ------------------------------------------------------------------ */

export interface StallDeskVendor {
  id: string;
  name: string;
  slug: string;
  live: boolean;
  products: string[];
  days: string[];
  approvedDates: string[] | null;
  lead: string | null;
}

export interface StallDesk {
  layout: StallLayout;
  vendors: StallDeskVendor[];
  assignments: AssignmentRecord[];
  attendance: AttendanceRecord[];
  /** Weekdays the market runs on; empty when nothing says. */
  weekdays: WeekdayCode[];
  timezone?: string;
  today: string;
  /** The market's pin, for placing rows on the map. */
  pin: { lat: number; lon: number } | null;
  /** False for a helper: they check vendors in but do not change the layout or who goes where. */
  canEdit: boolean;
}

/** Everything the stall screens need, or null when the account is not on the market's team. Helpers get check-in only. */
export async function stallDesk(user: SessionUser, market: FarmerMarket): Promise<StallDesk | null> {
  const access = await marketAccess(user, market.id);
  if (!access.role && !(await canReviewApplications(user, market.id))) return null;
  const today = marketToday(market).from;
  const since = addDays(today, -ATTENDANCE_LOG_DAYS);
  const [layout, roster, assignments, attendance] = await Promise.all([
    getStallLayout(market.id),
    approvedVendors(market.id),
    assignmentRecords(market.id, addDays(today, -14)),
    attendanceRecords(market.id, since),
  ]);
  const lat = market.location?.lat;
  const lon = market.location?.lon;
  return {
    layout,
    vendors: roster.map(({ id, name, slug, live, products, days, approvedDates, lead }) => ({ id, name, slug, live, products, days, approvedDates, lead })),
    assignments: activeAssignments(assignments, roster),
    attendance,
    weekdays: weekdaysOfMarket(market, assignments, roster.map((vendor) => vendor.days)),
    today,
    timezone: marketTimezone(market),
    pin: typeof lat === 'number' && typeof lon === 'number' && Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null,
    canEdit: access.can('manage'),
  };
}

/** Save the whole layout. Stalls that are gone take their assignments with them. */
export async function saveStallLayout(user: SessionUser, market: FarmerMarket, input: unknown): Promise<ActionResult> {
  if (!(await canReviewApplications(user, market.id))) return NOT_ALLOWED;
  const parsed = stallLayoutSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Check the layout and try again.' };
  const layout = parsed.data;
  const db = getDb();
  const before = await getStallLayout(market.id);
  const stallIds = flatStalls(layout).map((stall) => stall.id);
  const now = new Date();
  await db.batch([
    db
      .insert(marketStallLayouts)
      .values({ marketId: market.id, layout, updatedBy: user.id, updatedAt: now })
      .onConflictDoUpdate({ target: marketStallLayouts.marketId, set: { layout, updatedBy: user.id, updatedAt: now } }),
    db
      .delete(stallAssignments)
      .where(and(eq(stallAssignments.marketId, market.id), stallIds.length ? notInArray(stallAssignments.stallId, stallIds) : undefined)),
  ]);
  // The market page only carries "has a stall map"; the map itself loads live.
  if (stallCount(before) === 0 !== (stallIds.length === 0)) await revalidateMarket(market.slug);
  return { ok: true };
}

export type PlanScope = { weekday: string } | { day: string };

/**
 * Save the plan for one weekday (the repeating default) or one calendar day
 * (stored as its differences from the default). The whole plan for that
 * scope is replaced, so two taps in a row can never leave half a swap.
 */
export async function saveStallPlan(user: SessionUser, market: FarmerMarket, scope: PlanScope, input: unknown): Promise<ActionResult> {
  if (!(await canReviewApplications(user, market.id))) return NOT_ALLOWED;
  const weekday = 'weekday' in scope && (WEEKDAY_CODES as readonly string[]).includes(scope.weekday) ? scope.weekday : null;
  const day = 'day' in scope ? isoDay(scope.day) : null;
  if (!weekday && !day) return { ok: false, error: 'Pick a market day first.' };
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, error: 'Check the stall plan and try again.' };

  const db = getDb();
  const [layout, roster] = await Promise.all([getStallLayout(market.id), approvedVendors(market.id)]);
  const entries = Object.entries(input as Record<string, unknown>).filter((entry): entry is [string, string] => typeof entry[1] === 'string');
  const allowed = new Set(roster.filter(vendor => allowedOn(vendor, day)).map(vendor => vendor.id));
  if (entries.some(([, id]) => !allowed.has(id))) {
    return { ok: false, error: 'A vendor is unavailable for this date or repeating plan. Reload the roster and try again.' };
  }
  const plan = cleanPlan(Object.fromEntries(entries.slice(0, 500)), new Set(flatStalls(layout).map((stall) => stall.id)), allowed);
  const stamp = { marketId: market.id, updatedBy: user.id, updatedAt: new Date() };

  if (weekday) {
    const rows = Object.entries(plan).map(([stallId, vendorId]) => ({ ...stamp, stallId, vendorId, weekday }));
    const clear = db.delete(stallAssignments).where(and(eq(stallAssignments.marketId, market.id), eq(stallAssignments.weekday, weekday)));
    if (rows.length) await db.batch([clear, db.insert(stallAssignments).values(rows)]);
    else await clear;
    return { ok: true };
  }

  const defaults = await db
    .select({ stallId: stallAssignments.stallId, vendorId: stallAssignments.vendorId, weekday: stallAssignments.weekday, day: stallAssignments.day })
    .from(stallAssignments)
    .where(and(eq(stallAssignments.marketId, market.id), eq(stallAssignments.weekday, weekdayOf(day!))));
  const rows = dayChanges(defaultPlan(defaults, weekdayOf(day!)), plan).map((change) => ({ ...stamp, ...change, day: day! }));
  const clear = db.delete(stallAssignments).where(and(eq(stallAssignments.marketId, market.id), eq(stallAssignments.day, day!)));
  if (rows.length) await db.batch([clear, db.insert(stallAssignments).values(rows)]);
  else await clear;
  return { ok: true };
}

async function approvedAt(marketId: string, vendorId: string, day: string): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(vendorId)) return false;
  const rows = await getDb()
    .select({ decisions: vendorApplications.decisions })
    .from(vendorApplications)
    .where(and(eq(vendorApplications.marketId, marketId), eq(vendorApplications.vendorId, vendorId), eq(vendorApplications.status, 'approved'), inCurrentSeason()));
  const configured = rows.find(row => row.decisions !== null);
  return rows.length > 0 && (!configured || allowedOn({ approvedDates: approvedSeasonDates(configured.decisions) }, day));
}

/** Check-in taps: here, not here, or undo (null), for one vendor or several at once. */
export async function setCheckIns(
  user: SessionUser,
  market: FarmerMarket,
  dayInput: string,
  entries: readonly { vendorId: string; value: CheckIn | null; stallLabel?: string }[],
): Promise<ActionResult> {
  // Check-in is a market-day task, so helpers can do it too.
  if (!(await marketAccess(user, market.id)).role && !(await canReviewApplications(user, market.id))) return NOT_ALLOWED;
  const day = isoDay(dayInput);
  const today = marketToday(market);
  if (!day || day > today.to) return { ok: false, error: 'Check-in opens on the market day.' };
  if (day < addDays(today.from, -ATTENDANCE_LOG_DAYS)) return { ok: false, error: 'That day is too far back to change.' };
  const allowed = new Set((await approvedVendors(market.id)).filter(vendor => allowedOn(vendor, day)).map((vendor) => vendor.id));
  const db = getDb();
  const now = new Date();
  const seen = new Set<string>();
  const writes = [];
  for (const entry of entries) {
    const value = entry?.value === null ? null : readCheckIn(entry?.value);
    if (!entry || typeof entry.vendorId !== 'string' || seen.has(entry.vendorId)) continue;
    if (entry.value !== null && !value) continue;
    if (!allowed.has(entry.vendorId)) return { ok: false, error: 'A vendor on this list is not approved for that date. Reload the page.' };
    seen.add(entry.vendorId);
    const set = {
      checkIn: value,
      checkedAt: value ? now : null,
      checkedBy: value ? user.id : null,
      stallLabel: typeof entry.stallLabel === 'string' ? entry.stallLabel.slice(0, 12) || null : null,
    };
    writes.push(
      db
        .insert(marketAttendance)
        .values({ marketId: market.id, vendorId: entry.vendorId, day, ...set })
        .onConflictDoUpdate({ target: [marketAttendance.marketId, marketAttendance.vendorId, marketAttendance.day], set }),
    );
  }
  if (writes.length === 0) return { ok: true };
  await db.batch(writes as [(typeof writes)[number], ...(typeof writes)[number][]]);
  return { ok: true };
}

/* ------------------------------------------------------------------ *
 * The vendor's market days
 * ------------------------------------------------------------------ */

export interface VendorMarketDay {
  day: string;
  /** What the vendor said, or null when they have not. */
  said: VendorSaid | null;
  note: string | null;
  /** Whether the market expects them when they say nothing. */
  usual: boolean;
  stall: { id: string; label: string; rowName: string; size: string; features: string[]; note?: string } | null;
}

export interface VendorMarketDays {
  market: { id: string; slug: string; name: string; city?: string; state?: string };
  hasLayout: boolean;
  days: VendorMarketDay[];
}

export interface VendorDaysDesk {
  vendorName: string;
  markets: VendorMarketDays[];
}

/** The next market days at every market that approved this vendor, with what they said and where they stand. */
export async function vendorMarketDays(user: SessionUser): Promise<VendorDaysDesk> {
  const vendor = await deskVendor(user);
  if (!vendor) return { vendorName: '', markets: [] };
  const profile = readVendorProfile(vendor.profile) ?? readVendorDraft(vendor.proposed);
  const applications = await getDb()
    .select({ marketId: vendorApplications.marketId, days: vendorApplications.days, decisions: vendorApplications.decisions })
    .from(vendorApplications)
    .where(and(eq(vendorApplications.vendorId, vendor.id), eq(vendorApplications.status, 'approved'), inCurrentSeason()));
  if (applications.length === 0) return { vendorName: profile.name || vendor.name, markets: [] };

  const found = new Map((await getMarketsByIds([...new Set(applications.map((row) => resolveMarketId(row.marketId, MERGES)))])).map((market) => [market.id, market]));
  // Resolve each distinct market once, without a round trip per market in series on Home.
  const markets = await Promise.all([...found.values()].map(async (market): Promise<VendorMarketDays> => {
    const today = marketToday(market).from;
    const [layout, assignments, attendance] = await Promise.all([
      getStallLayout(market.id),
      assignmentRecords(market.id, today),
      attendanceRecords(market.id, today, vendor.id),
    ]);
    // More than one approved application here (one a season, say): the days add up.
    const rows = applications.filter((row) => resolveMarketId(row.marketId, MERGES) === market.id);
    const mine = rows.map(row => readDays(row.days));
    const approvedDates = approvedSeasonDates(rows.find(row => row.decisions !== null)?.decisions ?? null);
    const days = mine.some((list) => list.length === 0) ? [] : [...new Set(mine.flat())];
    const weekdays = weekdaysOfMarket(market, assignments, [days]);
    const usable = approvedDates ? assignments.filter(a => a.vendorId !== vendor.id || (a.day && approvedDates.includes(a.day))) : assignments;
    const schedule = rosterDays([{ approvedDates }], today, weekdays, 4, VENDOR_DAYS_AHEAD).filter(day => allowedOn({ approvedDates }, day));
    const stalls = new Map(flatStalls(layout).map((stall) => [stall.id, stall]));
    return {
      market: { id: market.id, slug: market.slug, name: market.name, city: market.city || undefined, state: market.state || undefined },
      hasLayout: stalls.size > 0,
      days: schedule.map((day): VendorMarketDay => {
        const record = attendance.find((row) => row.day === day);
        const stallId = stallOfVendor(resolveDay(usable, day).plan, vendor.id);
        const stall = stallId ? stalls.get(stallId) : undefined;
        return {
          day,
          said: record?.vendorStatus ?? null,
          note: record?.vendorNote ?? null,
          usual: approvedDates !== null || expectedOn(days, day, null),
          stall: stall ? stallSummary(stall) : null,
        };
      }),
    };
  }));
  markets.sort((a, b) => a.market.name.localeCompare(b.market.name));
  return { vendorName: profile.name || vendor.name, markets };
}

function stallSummary(stall: FlatStall) {
  return {
    id: stall.id,
    label: stall.label,
    rowName: stall.rowName,
    size: `${stall.width} x ${stall.depth} ft`,
    features: stall.features as string[],
    note: stall.note,
  };
}

/** A vendor's answer for one market day: coming, not coming, or back to "as usual" (null). */
export async function setVendorAttendance(
  user: SessionUser,
  input: { marketId: string; day: string; said: VendorSaid | null; note?: string },
): Promise<ActionResult> {
  const vendor = await deskVendor(user);
  if (!vendor) return { ok: false, error: 'Set up your vendor profile first.' };
  const day = isoDay(input.day);
  const [market] = await getMarketsByIds([String(input.marketId)]);
  if (!market) return { ok: false, error: 'This market is unavailable.' };
  const today = marketToday(market);
  if (!day || day < today.from || day > addDays(today.to, VENDOR_DAYS_AHEAD)) return { ok: false, error: 'Pick one of the coming market days.' };
  const said = input.said === null ? null : readVendorSaid(input.said);
  if (input.said !== null && !said) return { ok: false, error: 'Pick coming or not coming.' };
  const marketId = String(input.marketId);
  if (!(await approvedAt(marketId, vendor.id, day))) return { ok: false, error: 'This market has not approved you for that date.' };
  const note = said === 'not_coming' && typeof input.note === 'string' ? input.note.replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim().slice(0, 200) || null : null;
  const set = { vendorStatus: said, vendorNote: note, vendorUpdatedAt: new Date() };
  await getDb()
    .insert(marketAttendance)
    .values({ marketId, vendorId: vendor.id, day, ...set })
    .onConflictDoUpdate({ target: [marketAttendance.marketId, marketAttendance.vendorId, marketAttendance.day], set });
  return { ok: true };
}

/* ------------------------------------------------------------------ *
 * The public stall map
 * ------------------------------------------------------------------ */

/** One indexed read of organizer check-ins, independent of the layout.
 * Read the published season timezone first. Legacy listings without a zone
 * only make a today claim while the entire US is on the same date. */
export async function publicHereToday(market: FarmerMarket, now = new Date()) {
  const { from, to } = marketToday(market, now);
  const rows = await getDb().select({
    slug: vendors.slug,
    name: sql<string | null>`${vendors.profile}->>'name'`,
    day: marketAttendance.day,
    checkIn: marketAttendance.checkIn,
    timezone: sql<string | null>`${marketSeasons.publishedForm} #>> '{offer,timezone}'`,
    decisions: vendorApplications.decisions,
  })
    .from(marketAttendance)
    .innerJoin(vendors, eq(vendors.id, marketAttendance.vendorId))
    .innerJoin(vendorApplications, and(
      eq(vendorApplications.vendorId, vendors.id),
      eq(vendorApplications.marketId, marketAttendance.marketId),
    ))
    .leftJoin(marketSeasons, and(eq(marketSeasons.marketId, marketAttendance.marketId), eq(marketSeasons.status, 'current')))
    .where(and(
      eq(marketAttendance.marketId, market.id),
      between(marketAttendance.day, from, to),
      eq(marketAttendance.checkIn, 'present'),
      isNotNull(marketAttendance.checkedBy),
      gte(marketAttendance.checkedAt, vendorApplications.createdAt),
      isNotNull(vendors.profile),
      isNull(vendors.suspendedAt),
      eq(vendorApplications.status, 'approved'),
      or(isNull(vendorApplications.seasonId), eq(vendorApplications.seasonId, marketSeasons.id)),
    ));
  const zone = rows[0]?.timezone ?? marketTimezone(market);
  if (!zone && from !== to) return [];
  const today = zone ? marketDay(zone, now) : from;
  return hereToday(rows.map(({ decisions, ...row }) => ({ ...row, approvedDates: approvedSeasonDates(decisions) })), today);
}

export interface PublicStallVendor {
  slug: string;
  name: string;
  products: string[];
  items: string[];
  cover?: { url: string; alt?: string };
}

export interface PublicStallDay {
  day: string;
  /** Stall id to vendor slug. */
  plan: Record<string, string>;
  /** Vendors who said they are not coming, or were marked absent. */
  away: string[];
  /** Vendors expected that day who have no stall on the plan. */
  unplaced: string[];
}

export interface PublicStallMap {
  timezone?: string;
  market: { slug: string; name: string };
  rows: StallLayout['rows'];
  onMap: boolean;
  vendors: Record<string, PublicStallVendor>;
  /** The next market days, soonest first. The browser picks the first that is not over at the market. */
  days: PublicStallDay[];
}

/** What the market page's stall map shows. Null when the market has no layout. Public: no session involved. */
export async function publicStallMap(market: FarmerMarket): Promise<PublicStallMap | null> {
  const layout = await getStallLayout(market.id);
  if (stallCount(layout) === 0) return null;
  const today = marketToday(market).from;
  const [roster, assignments, attendance] = await Promise.all([
    approvedVendors(market.id),
    assignmentRecords(market.id, today),
    attendanceRecords(market.id, today),
  ]);
  // Only vendors with a public page are ever named.
  const listed = roster.filter((vendor) => vendor.live);
  const slugOf = new Map(listed.map((vendor) => [vendor.id, vendor.slug]));
  const weekdays = weekdaysOfMarket(market, assignments, roster.map((vendor) => vendor.days));
  const active = activeAssignments(assignments, roster);
  const days = rosterDays(roster, today, weekdays, 3, 21).map((day): PublicStallDay => {
    const { plan } = resolveDay(active, day);
    const records = new Map(attendance.filter((row) => row.day === day).map((row) => [row.vendorId, row]));
    const publicPlan: StallPlan = {};
    const placed = new Set<string>();
    for (const [stallId, vendorId] of Object.entries(plan)) {
      const slug = slugOf.get(vendorId);
      if (!slug) continue;
      publicPlan[stallId] = slug;
      placed.add(vendorId);
    }
    const away: string[] = [];
    const unplaced: string[] = [];
    for (const vendor of listed) {
      if (!allowedOn(vendor, day)) continue;
      const record = records.get(vendor.id);
      const gone = record?.checkIn === 'absent' || (record?.vendorStatus === 'not_coming' && record.checkIn !== 'present');
      if (gone) {
        if (placed.has(vendor.id)) away.push(vendor.slug);
        continue;
      }
      if (!placed.has(vendor.id) && (record?.checkIn === 'present' || expectedOn(vendor.days, day, record?.vendorStatus ?? null))) unplaced.push(vendor.slug);
    }
    return { day, plan: publicPlan, away, unplaced };
  });
  return {
    market: { slug: market.slug, name: market.name },
    timezone: marketTimezone(market),
    rows: layout.rows,
    onMap: layoutOnMap(layout),
    vendors: Object.fromEntries(listed.filter(vendor => days.some(({ day }) => allowedOn(vendor, day))).map(({ slug, name, products, items, cover }) => [slug, { slug, name, products, items, cover }])),
    days,
  };
}

/** Market ids that have at least one stall, for the market page's "show the stall map" flag. */
export async function marketIdsWithStalls(): Promise<Set<string>> {
  const rows = await getDb()
    .select({ marketId: marketStallLayouts.marketId })
    .from(marketStallLayouts)
    .where(sql`jsonb_array_length(${marketStallLayouts.layout} -> 'rows') > 0`);
  return new Set(rows.map((row) => row.marketId));
}
