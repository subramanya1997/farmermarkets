/**
 * Market seasons: what organizers and vendors can do with them.
 *
 * A season is one selling year of a market. It has its own application
 * window, its own application form (the organizer's questions) and its own
 * list of accepted product categories with optional caps. Every application
 * belongs to a season, and the public page shows the vendors approved for
 * the `current` one.
 *
 * - An organizer starts next season with one tap: it copies this season's
 *   form and categories, moves the dates on a year and saves privately as `upcoming`,
 *   so the organizer can review the copy before inviting vendors.
 * - "Make it the current season" is the changeover: the public vendor list
 *   becomes the vendors approved for the new season. Anyone still waiting or
 *   wait-listed moves along with it, so nobody is dropped without an answer.
 * - A vendor who sold at the market applies again with one tap; their
 *   answers and the documents that have not expired come along.
 * - The wait-list is a third decision next to approve and deny, with an
 *   order the organizer can change. Approving from it is the same one tap as
 *   any approval (`decideApplication` in src/lib/vendors.ts).
 *
 * As everywhere in the vendor code: ids from a form are loaded by id AND
 * market, and decisions start with a guarded UPDATE, because the neon-http
 * driver has no interactive transactions.
 */
import 'server-only';
import { marketTimezone, marketToday } from './marketClock';
import { revalidatePath } from 'next/cache';
import { and, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { dbSchema, getDb } from '@/db';
import type { FarmerMarket } from '@/app/api/markets/data';
import { getMarketsByIds, isAdmin, revalidateMarket, type SessionUser } from './organizer';
import { sendOrganizerEmail } from './organizerEmails';
import { notify } from './notify';
import {
  nextSeasonName,
  plusOneYear,
  seasonCategoriesSchema,
  seasonDetailsSchema,
  seasonQuestionsSchema,
  waitlistOrder,
} from './seasonRules';
import { ensureCurrentSeason, seasonOf, seasonToday, seasonView, seasonsFor, waitlistRows, type SeasonRow, type SeasonView } from './seasonsData';
import { offerSchema, publishProblem } from './seasonIntake';
import type { PublishedForm } from './seasonOffer';
import { readQuestions, readCategories } from './seasonRules';
import { seasonOpenEmail, waitlistedEmail } from './seasonEmails';
import { canReviewApplications } from './applicationAccess';
import { inLiveSeason } from './seasonsSql';
import { getChecklist, getVendorForUser, submitApplication, type VendorActionResult } from './vendors';

const { user: userTable, vendors, vendorApplications, vendorDocuments, vendorDocumentSubmissions, marketSeasons } = dbSchema;

const UUID = /^[0-9a-f-]{36}$/;
const NOT_MANAGER: VendorActionResult = { ok: false, error: 'You do not manage this market.' };

function fieldErrors(error: { issues: { path: PropertyKey[]; message: string }[] }) {
  return error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }));
}

/* ------------------------------------------------------------------ *
 * Organizer: season settings
 * ------------------------------------------------------------------ */

/**
 * The live season a settings form is saving to. `seasonId` is the upcoming
 * season's id, or null for the current one (written if the market
 * has not saved one yet). A season that has ended cannot be edited.
 */
async function editableSeason(user: SessionUser, market: FarmerMarket, seasonId: string | null | undefined): Promise<SeasonRow | null> {
  const db = getDb();
  if (seasonId !== null && seasonId !== undefined) {
    if (!UUID.test(seasonId)) return null;
    const [row] = await db
      .select()
      .from(marketSeasons)
      .where(and(eq(marketSeasons.id, seasonId), eq(marketSeasons.marketId, market.id)))
      .limit(1);
    return !row || row.status === 'past' ? null : row;
  }
  return ensureCurrentSeason(market.id, user.id);
}

function refresh(market: FarmerMarket) {
  revalidatePath(`/dashboard/markets/${market.slug}`, 'layout');
}

const CONFLICT = { ok: false as const, error: 'The season changed in another tab. Reload and review the latest settings.' };

async function writeSettings(market: FarmerMarket, row: SeasonRow, version: number | undefined,
  changes: Partial<typeof marketSeasons.$inferInsert>, message: string): Promise<VendorActionResult> {
  if (version !== row.formVersion) return CONFLICT;
  const [updated] = await getDb().update(marketSeasons)
    .set({ ...changes, formVersion: version + 1, updatedAt: new Date() })
    .where(and(eq(marketSeasons.id, row.id), eq(marketSeasons.status, row.status), eq(marketSeasons.formVersion, version)))
    .returning({ id: marketSeasons.id });
  if (!updated) return CONFLICT;
  refresh(market);
  return { ok: true, message };
}

export async function saveOffer(user: SessionUser, market: FarmerMarket, seasonId: string | null, version: number,
  mode: 'save' | 'publish' | 'pause' | 'resume', input: unknown): Promise<VendorActionResult> {
  if (!(await canReviewApplications(user, market.id))) return NOT_MANAGER;
  const row = await editableSeason(user, market, seasonId);
  if (!row || version !== row.formVersion) return CONFLICT;
  if (mode === 'pause' || mode === 'resume') {
    if (!row.publishedForm) return { ok: false, error: 'Publish a form first.' };
    return writeSettings(market, row, version, { paused: mode === 'pause' },
      mode === 'pause' ? 'New applications paused.' : 'Registration now follows the published schedule.');
  }
  // Never trust a device clock, browser setting or posted time zone.
  const result = offerSchema.safeParse({
    ...(input && typeof input === 'object' ? input : {}),
    timezone: marketTimezone(market) ?? '',
  });
  if (!result.success) return { ok: false, error: result.error.issues[0].message, fieldErrors: fieldErrors(result.error) };
  const offer = result.data;
  offer.dates.sort();
  if (mode === 'save') return writeSettings(market, row, version, { offerDraft: offer }, 'Draft saved. The live application is unchanged.');
  if (mode !== 'publish') return CONFLICT;
  const problem = publishProblem(offer, row);
  if (problem) return { ok: false, error: problem };
  const publishedForm: PublishedForm = {
    revision: (row.publishedForm?.revision ?? 0) + 1,
    publishedAt: new Date().toISOString(), publishedBy: user.id, offer,
    name: row.name, startsOn: row.startsOn, endsOn: row.endsOn,
    applicationsOpenOn: row.applicationsOpenOn, applicationsCloseOn: row.applicationsCloseOn,
    questions: readQuestions(row.questions), categories: readCategories(row.categories),
  };
  return writeSettings(market, row, version, { offerDraft: offer, publishedForm, legacy: false },
    row.paused ? 'Published. Applications remain paused.' : 'Published. Registration follows your application dates.');
}

export async function saveSeasonDetails(user: SessionUser, market: FarmerMarket, seasonId: string | null, input: unknown, version?: number): Promise<VendorActionResult> {
  if (!(await canReviewApplications(user, market.id))) return NOT_MANAGER;
  const parsed = seasonDetailsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'Some fields need a fix before you save.', fieldErrors: fieldErrors(parsed.error) };
  const season = await editableSeason(user, market, seasonId);
  if (!season) return { ok: false, error: 'That season has ended and can no longer be changed.' };
  return writeSettings(market, season, version, {
    name: parsed.data.name,
    startsOn: parsed.data.starts_on,
    endsOn: parsed.data.ends_on,
    applicationsOpenOn: parsed.data.applications_open_on,
    applicationsCloseOn: parsed.data.applications_close_on,
  }, season.legacy ? 'Season saved.' : 'Season draft saved. Publish to share changes.');
}

export async function saveSeasonQuestions(user: SessionUser, market: FarmerMarket, seasonId: string | null, input: unknown, version?: number): Promise<VendorActionResult> {
  if (!(await canReviewApplications(user, market.id))) return NOT_MANAGER;
  const parsed = seasonQuestionsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'Some questions need a fix before you save.', fieldErrors: fieldErrors(parsed.error) };
  const season = await editableSeason(user, market, seasonId);
  if (!season) return { ok: false, error: 'That season has ended and can no longer be changed.' };
  // Choice questions keep only their choices; other types carry none.
  const questions = parsed.data.map((question) =>
    question.type === 'single' || question.type === 'multi' ? question : { ...question, options: undefined },
  );
  return writeSettings(market, season, version, { questions }, season.legacy ? 'Questions saved.' : 'Draft saved. Publish to share changes.');
}

export async function saveSeasonCategories(user: SessionUser, market: FarmerMarket, seasonId: string | null, input: unknown, version?: number): Promise<VendorActionResult> {
  if (!(await canReviewApplications(user, market.id))) return NOT_MANAGER;
  const parsed = seasonCategoriesSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'Check the limits: each one is a whole number from 1 to 500.', fieldErrors: fieldErrors(parsed.error) };
  if (parsed.data.limited && parsed.data.allowed.length === 0) {
    return { ok: false, error: 'Pick at least one category, or switch back to taking every category.' };
  }
  const season = await editableSeason(user, market, seasonId);
  if (!season) return { ok: false, error: 'That season has ended and can no longer be changed.' };
  return writeSettings(market, season, version, { categories: parsed.data }, season.legacy ? 'Categories saved.' : 'Draft saved. Publish to share changes.');
}

/* ------------------------------------------------------------------ *
 * Organizer: next season
 * ------------------------------------------------------------------ */

/** One tap: next season, with this season's form and categories, dates moved on a year, awaiting publication. */
export async function startNextSeason(user: SessionUser, market: FarmerMarket): Promise<VendorActionResult & { seasonId?: string }> {
  if (!(await canReviewApplications(user, market.id))) return NOT_MANAGER;
  const current = await ensureCurrentSeason(market.id, user.id);
  const today = marketToday(market).from;
  const source = current.publishedForm ?? current;
  const template = current.publishedForm?.offer ?? current.offerDraft;
  const [created] = await getDb()
    .insert(marketSeasons)
    .values({
      marketId: market.id,
      name: nextSeasonName(source.name, today),
      status: 'upcoming',
      startsOn: plusOneYear(source.startsOn),
      endsOn: plusOneYear(source.endsOn),
      legacy: false,
      // Review next year's schedule, sold-out days and legal agreement afresh.
      offerDraft: template ? { ...template, agreement: '', dates: [], types: template.types.map(type => ({ ...type, soldOut: [] })) } : null,
      applicationsOpenOn: null,
      applicationsCloseOn: null,
      questions: source.questions ?? readQuestions(null).filter(q => !['starter-products', 'starter-space'].includes(q.id)),
      categories: source.categories,
      createdBy: user.id,
    })
    // The partial unique index allows one upcoming season per market.
    .onConflictDoNothing()
    .returning();
  if (!created) return { ok: false, error: 'Next season is already set up. Reload the page to see it.' };
  refresh(market);
  return { ok: true, seasonId: created.id, message: `${created.name} is a private draft. Review dates and publish when ready.` };
}

/** Vendors approved this season who have not applied to the upcoming one. */
async function returningVendors(currentId: string, upcomingId: string) {
  const db = getDb();
  const [approved, applied] = await Promise.all([
    db
      .select({ vendorId: vendors.id, email: userTable.email })
      .from(vendorApplications)
      .innerJoin(vendors, eq(vendors.id, vendorApplications.vendorId))
      .innerJoin(userTable, eq(userTable.id, vendors.userId))
      .where(and(eq(vendorApplications.seasonId, currentId), eq(vendorApplications.status, 'approved'), isNull(vendors.suspendedAt))),
    db.select({ vendorId: vendorApplications.vendorId }).from(vendorApplications).where(eq(vendorApplications.seasonId, upcomingId)),
  ]);
  const done = new Set(applied.map((row) => row.vendorId));
  return approved.filter((row) => !done.has(row.vendorId));
}

/** How many of this season's vendors could still be invited back, for the button's label. */
export async function returningVendorCount(current: SeasonView, upcoming: SeasonView | null): Promise<number> {
  if (!current.id || !upcoming?.id) return 0;
  return (await returningVendors(current.id, upcoming.id)).length;
}

/** One tap, once per season: tell this season's vendors that next season is open. */
export async function inviteReturningVendors(user: SessionUser, market: FarmerMarket): Promise<VendorActionResult> {
  if (!(await canReviewApplications(user, market.id))) return NOT_MANAGER;
  const seasons = await seasonsFor(market.id);
  const { current, upcoming } = seasons;
  if (!current.id || !upcoming?.id) return { ok: false, error: 'Start next season first.' };
  if (upcoming.window !== 'open' || !(await getChecklist(market.id)).settings.accepting) {
    return { ok: false, error: 'Applications for next season are not open, so there is nothing to invite vendors to yet.' };
  }
  // Claim the send first, so two taps cannot email everyone twice.
  const [claimed] = await getDb()
    .update(marketSeasons)
    .set({ returningInvited: true, updatedAt: new Date() })
    .where(and(eq(marketSeasons.id, upcoming.id), eq(marketSeasons.returningInvited, false)))
    .returning({ id: marketSeasons.id });
  if (!claimed) return { ok: false, error: 'Your vendors were already invited back for this season.' };
  const people = await returningVendors(current.id, upcoming.id);
  const content = seasonOpenEmail({ marketName: market.name, marketSlug: market.slug, seasonName: upcoming.name, seasonId: upcoming.id, closesOn: upcoming.applicationsCloseOn });
  let sent = 0;
  for (let index = 0; index < people.length; index += 10) {
    const results = await Promise.all(people.slice(index, index + 10).map((person) => sendOrganizerEmail(person.email, content)));
    sent += results.filter(Boolean).length;
  }
  refresh(market);
  if (people.length === 0) return { ok: true, message: 'Everyone from this season has already applied again.' };
  return { ok: true, message: `Emailed ${sent} ${sent === 1 ? 'vendor' : 'vendors'}. They have a link to this season’s application.` };
}

export interface ChangeoverPreview {
  /** Vendors approved for the upcoming season: the public list after the change. */
  joining: number;
  /** On the public page now, and not approved for the upcoming season: they come off. */
  leaving: number;
  /** Waiting or wait-listed this season: they move to the new one. */
  carried: number;
}

export async function changeoverPreview(current: SeasonView, upcoming: SeasonView | null): Promise<ChangeoverPreview | null> {
  if (!upcoming?.id) return null;
  const ids = current.id ? [current.id, upcoming.id] : [upcoming.id];
  const rows = await getDb()
    .select({ vendorId: vendorApplications.vendorId, seasonId: vendorApplications.seasonId, status: vendorApplications.status })
    .from(vendorApplications)
    .where(inArray(vendorApplications.seasonId, ids));
  const next = rows.filter((row) => row.seasonId === upcoming.id);
  const now = rows.filter((row) => row.seasonId === current.id);
  const nextApproved = new Set(next.filter((row) => row.status === 'approved').map((row) => row.vendorId));
  const inNext = new Set(next.map((row) => row.vendorId));
  return {
    joining: nextApproved.size,
    leaving: now.filter((row) => row.status === 'approved' && !nextApproved.has(row.vendorId)).length,
    carried: now.filter((row) => (row.status === 'pending' || row.status === 'waitlisted') && (Boolean(upcoming.offer || upcoming.privateDraft) || !inNext.has(row.vendorId))).length,
  };
}

/**
 * The changeover: the upcoming season becomes the current one and the old one
 * ends. Applications still waiting or wait-listed in the old season move to
 * the new one (unless the vendor already applied there), so they keep their
 * place in line. One batch, which neon-http runs as a single transaction.
 */
export async function makeSeasonCurrent(user: SessionUser, market: FarmerMarket, seasonId: string): Promise<VendorActionResult> {
  if (!(await canReviewApplications(user, market.id))) return NOT_MANAGER;
  const seasons = await seasonsFor(market.id);
  const upcoming = seasons.upcoming;
  if (!upcoming?.id || upcoming.id !== seasonId) return { ok: false, error: 'That season is already the current one. Reload the page.' };
  const db = getDb();
  const now = new Date();
  if (upcoming.privateDraft) return { ok: false, error: 'Publish the new application before changing seasons.' };
  const oldId = seasons.current.id;
  const endOld = db.update(marketSeasons).set({ status: 'past', updatedAt: now }).where(and(eq(marketSeasons.marketId, market.id), eq(marketSeasons.status, 'current'), oldId ? eq(marketSeasons.id, oldId) : undefined));
  const startNew = db.update(marketSeasons).set({ status: 'current', updatedAt: now }).where(and(eq(marketSeasons.id, upcoming.id), eq(marketSeasons.status, 'upcoming')));
  // Rows without a season were in the old (default) season too.
  const inOld = oldId
    ? or(eq(vendorApplications.seasonId, oldId), isNull(vendorApplications.seasonId))
    : isNull(vendorApplications.seasonId);
  const undecided = and(eq(vendorApplications.marketId, market.id), inOld, inArray(vendorApplications.status, ['pending', 'waitlisted']));
  const carry = db
    .update(vendorApplications)
    .set({ seasonId: upcoming.id, updatedAt: now })
    .where(
      and(
        undecided,
        // Never transfer signatures or bypass the new season's application.
        upcoming.offer ? sql`false` : isNull(vendorApplications.submission),
        sql`not exists (select 1 from ${vendorApplications} as other where other.vendor_id = ${vendorApplications.vendorId} and other.market_id = ${vendorApplications.marketId} and other.season_id = ${upcoming.id})`,
      ),
    );
  // Whoever is left applied to both seasons: the newer application stands.
  const closeRest = db.update(vendorApplications).set({ status: 'withdrawn', waitlistPosition: null, updatedAt: now }).where(undecided);
  // An approved row without a season would read as current again: pin it to the season that ended.
  const pinLegacy = oldId
    ? db.update(vendorApplications).set({ seasonId: oldId }).where(and(eq(vendorApplications.marketId, market.id), isNull(vendorApplications.seasonId)))
    : null;
  await db.batch(pinLegacy ? [endOld, startNew, carry, closeRest, pinLegacy] : [endOld, startNew, carry, closeRest]);
  refresh(market);
  await revalidateMarket(market.slug);
  revalidatePath('/vendors', 'layout');
  return { ok: true, message: `${upcoming.name} is now the current season. Your market page shows approved vendors with public profiles.` };
}

/* ------------------------------------------------------------------ *
 * Organizer: the wait-list
 * ------------------------------------------------------------------ */

async function loadForDecision(user: SessionUser, applicationId: string, marketId: string) {
  if (!UUID.test(applicationId) || !(await canReviewApplications(user, marketId))) return null;
  const [row] = await getDb()
    .select({ application: vendorApplications, vendor: vendors, email: userTable.email })
    .from(vendorApplications)
    .innerJoin(vendors, eq(vendors.id, vendorApplications.vendorId))
    .innerJoin(userTable, eq(userTable.id, vendors.userId))
    .where(and(eq(vendorApplications.id, applicationId), eq(vendorApplications.marketId, marketId), inLiveSeason()))
    .limit(1);
  if (!row || row.vendor.suspendedAt || (!row.vendor.profile && !row.application.business)) return null;
  return row;
}

/** Everyone on a season's wait-list, in line order. */
async function waitlistOf(seasonId: string) {
  return waitlistOrder(await waitlistRows([seasonId]));
}

/**
 * The third decision: not a yes, not a no. A waiting application goes to the
 * end of its season's wait-list and the vendor is told their place.
 */
export async function waitlistApplication(
  user: SessionUser,
  market: FarmerMarket,
  applicationId: string,
  note?: string,
): Promise<VendorActionResult> {
  const row = await loadForDecision(user, applicationId, market.id);
  if (!row) return { ok: false, error: 'Unknown application.' };
  if (row.application.status !== 'pending') return { ok: false, error: 'This application was already decided.' };
  const db = getDb();
  const seasons = await seasonsFor(market.id);
  const season = seasonOf(seasons, row.application.seasonId) ?? seasons.current;
  if (season.status === 'past') return { ok: false, error: `The ${season.name} has ended, so this can no longer be changed.` };
  const seasonId = season.id ?? (await ensureCurrentSeason(market.id, user.id)).id;
  const line = await waitlistOf(seasonId);
  const position = Math.max(0, ...line.map((entry) => entry.waitlistPosition ?? 0)) + 1;
  const now = new Date();
  const [decided] = await db
    .update(vendorApplications)
    .set({
      status: 'waitlisted',
      seasonId,
      waitlistPosition: position,
      decidedBy: user.id,
      decidedRole: null,
      decisionNote: note || null,
      decidedAt: now,
      updatedAt: now,
    })
    // Only while it is still waiting, so two people deciding at once cannot both win.
    .where(and(eq(vendorApplications.id, applicationId), eq(vendorApplications.marketId, market.id), eq(vendorApplications.status, 'pending'), inLiveSeason()))
    .returning({ id: vendorApplications.id });
  if (!decided) return { ok: false, error: 'This application was already decided.' };
  const place = line.length + 1;
  await sendOrganizerEmail(row.email, waitlistedEmail({ marketName: market.name, seasonName: season.name, place, note }));
  await notify({
    to: row.vendor.userId,
    kind: 'application_decided',
    title: `${market.name} put you on its wait-list at number ${place}`,
    body: note || null,
    href: `/vendor/markets/apply?market=${market.slug}&season=${seasonId}`,
    marketId: market.id,
  });
  revalidatePath('/dashboard', 'layout');
  return { ok: true, message: `On the wait-list at number ${place}. We emailed the vendor.` };
}

/** The admin's vendor page has an application id and no market: find the market, then decide the same way. */
export async function waitlistApplicationAsAdmin(user: SessionUser, applicationId: string, note?: string): Promise<VendorActionResult> {
  if (!isAdmin(user) || !UUID.test(applicationId)) return { ok: false, error: 'Unknown application.' };
  const [row] = await getDb()
    .select({ marketId: vendorApplications.marketId })
    .from(vendorApplications)
    .where(eq(vendorApplications.id, applicationId))
    .limit(1);
  if (!row || !(await canReviewApplications(user, row.marketId))) return { ok: false, error: 'Unknown application.' };
  const [market] = await getMarketsByIds([row.marketId]);
  if (!market) return { ok: false, error: 'We could not find the market for this application.' };
  return waitlistApplication(user, market, applicationId, note);
}

/** Move a wait-listed vendor one place up or down the line. */
export async function moveOnWaitlist(user: SessionUser, market: FarmerMarket, applicationId: string, direction: 'up' | 'down'): Promise<VendorActionResult> {
  const row = await loadForDecision(user, applicationId, market.id);
  if (!row || row.application.status !== 'waitlisted' || !row.application.seasonId) return { ok: false, error: 'This vendor is no longer on the wait-list. Reload the page.' };
  const seasonId = row.application.seasonId;
  const line = await waitlistOf(seasonId);
  const from = line.findIndex((entry) => entry.id === applicationId);
  const to = direction === 'up' ? from - 1 : from + 1;
  if (from < 0 || to < 0 || to >= line.length) return { ok: true };
  const order = line.map((entry) => entry.id);
  [order[from], order[to]] = [order[to], order[from]];
  const db = getDb();
  // Renumber the whole line: it is short, and it leaves no ties or gaps behind.
  const updates = order.map((id, index) =>
    db
      .update(vendorApplications)
      .set({ waitlistPosition: index + 1 })
      .where(and(
        eq(vendorApplications.id, id), eq(vendorApplications.marketId, market.id),
        eq(vendorApplications.seasonId, seasonId), eq(vendorApplications.status, 'waitlisted'), inLiveSeason(),
      )),
  );
  await db.batch(updates as [(typeof updates)[number], ...(typeof updates)[number][]]);
  revalidatePath(`/dashboard/markets/${market.slug}/vendors`, 'layout');
  return { ok: true };
}

/* ------------------------------------------------------------------ *
 * Vendor: apply again
 * ------------------------------------------------------------------ */

/**
 * One tap for a vendor who sold at the market before: a new application for
 * the season now taking them, with last time's days, stall note, category
 * and answers, plus every document that was on file and has not expired.
 * `needsForm`: the new form asks something they have not answered, so the
 * page sends them to the form (already filled in) instead.
 */
export async function applyAgain(user: SessionUser, market: FarmerMarket, seasonId: string | null): Promise<VendorActionResult & { needsForm?: boolean }> {
  const vendor = await getVendorForUser(user.id);
  if (!vendor) return { ok: false, error: 'Set up your vendor profile first.' };
  const db = getDb();
  const [rows, seasons] = await Promise.all([
    db
      .select()
      .from(vendorApplications)
      .where(and(eq(vendorApplications.vendorId, vendor.id), eq(vendorApplications.marketId, market.id)))
      .orderBy(desc(vendorApplications.createdAt)),
    seasonsFor(market.id),
  ]);
  const target = [seasons.upcoming, seasons.current].find((season) => season && season.id === seasonId && season.window === 'open');
  if (!target) return { ok: false, error: 'That season is not taking applications right now. Reload the page.' };
  if (rows.some((row) => (row.seasonId ?? seasons.current.id) === target.id)) {
    return { ok: false, error: 'You already applied for this season. Reload the page to see it.' };
  }
  if (target.offer) return { ok: false, needsForm: true, error: 'Confirm the new season’s dates and agreement.' };
  const source = rows.find((row) => row.status === 'approved') ?? rows[0];
  if (!source) return { ok: false, needsForm: true, error: 'Fill in the application to apply.' };
  const result = await submitApplication(user, market, {
    season_id: target.id,
    days: Array.isArray(source.days) ? source.days.filter((day): day is string => typeof day === 'string') : [],
    stall_note: source.stallNote ?? '',
    message: '',
    category: source.category,
    // The new season's form usually keeps last season's questions, ids and all.
    answers: source.answers,
  });
  if (!result.ok) {
    return result.fieldErrors?.length
      ? { ok: false, needsForm: true, error: 'This season asks a few new questions. Answer them and send.' }
      : result;
  }

  // Documents still on file and not expired come along, with the market's earlier verdict.
  let carried = 0;
  if (result.applicationId) {
    const [checklist, submissions] = await Promise.all([
      getChecklist(market.id),
      db
        .select({ submission: vendorDocumentSubmissions, expiresOn: vendorDocuments.expiresOn })
        .from(vendorDocumentSubmissions)
        .innerJoin(vendorDocuments, eq(vendorDocuments.id, vendorDocumentSubmissions.documentId))
        .where(eq(vendorDocumentSubmissions.applicationId, source.id)),
    ]);
    const asked = new Set(checklist.items.filter((item) => !item.archived).map((item) => item.id));
    const today = seasonToday();
    const valid = submissions.filter(
      (row) => asked.has(row.submission.requirementKey) && row.submission.status !== 'rejected' && !(row.expiresOn && row.expiresOn < today),
    );
    if (valid.length) {
      await db
        .insert(vendorDocumentSubmissions)
        .values(
          valid.map(({ submission }) => ({
            applicationId: result.applicationId!,
            requirementKey: submission.requirementKey,
            documentId: submission.documentId,
            status: submission.status,
            decidedBy: submission.decidedBy,
            decidedAt: submission.decidedAt,
          })),
        )
        .onConflictDoNothing();
      carried = valid.length;
    }
  }
  const documents = carried ? ` ${carried === 1 ? '1 document' : `${carried} documents`} came along.` : '';
  return { ok: true, message: `Applied for the ${target.name} with your answers from last time.${documents} We will email you when it is decided.` };
}

/** Re-exported for pages that only need to read. */
export { seasonView };
