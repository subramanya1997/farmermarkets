/**
 * Reading market seasons (see src/lib/seasons.ts for what organizers and
 * vendors can do with them). A market that never set one up still has a
 * season: `seasonsFor` hands back a default current season that exists only
 * in memory, and `ensureCurrentSeason` writes it the first time something
 * needs a real row (an application, or the organizer saving a setting).
 */
import 'server-only';
import { marketDay, type SeasonOffer } from './seasonOffer';
import { and, asc, desc, eq, inArray, isNotNull, isNull, ne, or } from 'drizzle-orm';
import { dbSchema, getDb } from '@/db';
import {
  applicationWindow,
  defaultSeasonName,
  readCategories,
  readQuestions,
  waitlistOrder,
  type SeasonCategories,
  type SeasonQuestion,
  type SeasonStatus,
  type WindowState,
} from './seasonRules';

const { marketSeasons, vendorApplications, vendors } = dbSchema;

export type SeasonRow = typeof marketSeasons.$inferSelect;

export interface SeasonView {
  offer: SeasonOffer | null;
  revision: number;
  privateDraft: boolean;
  paused: boolean;
  /** Null for the default season of a market that has not saved one yet. */
  id: string | null;
  marketId: string;
  name: string;
  status: SeasonStatus;
  startsOn: string | null;
  endsOn: string | null;
  applicationsOpenOn: string | null;
  applicationsCloseOn: string | null;
  questions: SeasonQuestion[];
  /** False while the form is still the starter template. */
  questionsEdited: boolean;
  categories: SeasonCategories;
  returningInvited: boolean;
  window: WindowState;
}

export interface MarketSeasons {
  current: SeasonView;
  upcoming: SeasonView | null;
  past: SeasonView[];
}

export function seasonToday(): string {
  return new Date().toISOString().slice(0, 10);
}

export function seasonView(row: SeasonRow, today = seasonToday()): SeasonView {
  const published = row.publishedForm;
  const live = published ?? row;
  const privateDraft = !row.legacy && !published;
  const day = published ? marketDay(published.offer.timezone) : today;
  return {
    id: row.id,
    marketId: row.marketId,
    name: live.name,
    status: row.status,
    startsOn: live.startsOn,
    endsOn: live.endsOn,
    applicationsOpenOn: live.applicationsOpenOn,
    applicationsCloseOn: live.applicationsCloseOn,
    questions: readQuestions(live.questions),
    questionsEdited: live.questions !== null,
    categories: readCategories(live.categories),
    offer: published?.offer ?? null,
    revision: published?.revision ?? 0,
    privateDraft,
    paused: row.paused,
    returningInvited: row.returningInvited,
    window: privateDraft || row.paused || row.status === 'past' || (published?.endsOn && day > published.endsOn) ? 'closed' : applicationWindow(live, day),
  };
}

function defaultSeason(marketId: string, today: string): SeasonView {
  return {
    offer: null, revision: 0, privateDraft: false, paused: false,
    id: null,
    marketId,
    name: defaultSeasonName(today),
    status: 'current',
    startsOn: null,
    endsOn: null,
    applicationsOpenOn: null,
    applicationsCloseOn: null,
    questions: readQuestions(null),
    questionsEdited: false,
    categories: readCategories(null),
    returningInvited: false,
    window: 'open',
  };
}

function group(marketId: string, rows: readonly SeasonRow[], today: string): MarketSeasons {
  const views = rows.map((row) => seasonView(row, today));
  return {
    current: views.find((season) => season.status === 'current') ?? defaultSeason(marketId, today),
    upcoming: views.find((season) => season.status === 'upcoming') ?? null,
    past: views.filter((season) => season.status === 'past'),
  };
}

/** Manager screen only. Never pass unpublished settings to an applicant. */
export async function seasonEditor(marketId: string) {
  const rows = await getDb().select().from(marketSeasons).where(and(eq(marketSeasons.marketId, marketId), ne(marketSeasons.status, 'past')));
  function editable(row?: SeasonRow) {
    const view = row ? seasonView(row) : defaultSeason(marketId, seasonToday());
    return {
      ...view,
      ...(row && {
        name: row.name, startsOn: row.startsOn, endsOn: row.endsOn,
        applicationsOpenOn: row.applicationsOpenOn, applicationsCloseOn: row.applicationsCloseOn,
        questions: readQuestions(row.questions), questionsEdited: row.questions !== null, categories: readCategories(row.categories),
      }),
      editor: {
        draft: row?.offerDraft ?? null, version: row?.formVersion ?? 0,
        published: row?.publishedForm ?? null, paused: row?.paused ?? false, legacy: row?.legacy ?? true,
      },
    };
  }
  const upcoming = rows.find(row => row.status === 'upcoming');
  return { current: editable(rows.find(row => row.status === 'current')), upcoming: upcoming ? editable(upcoming) : null };
}

/** A market's seasons. Creates nothing. */
export async function seasonsFor(marketId: string): Promise<MarketSeasons> {
  const rows = await getDb().select().from(marketSeasons).where(eq(marketSeasons.marketId, marketId)).orderBy(desc(marketSeasons.createdAt));
  return group(marketId, rows, seasonToday());
}

export async function seasonsForMarkets(marketIds: readonly string[]): Promise<Map<string, MarketSeasons>> {
  const ids = [...new Set(marketIds)];
  const today = seasonToday();
  const rows = ids.length
    ? await getDb().select().from(marketSeasons).where(inArray(marketSeasons.marketId, ids)).orderBy(desc(marketSeasons.createdAt))
    : [];
  return new Map(ids.map((id) => [id, group(id, rows.filter((row) => row.marketId === id), today)]));
}

/** The market's current season as a real row, written on first need. Safe when two requests race. */
export async function ensureCurrentSeason(marketId: string, userId?: string): Promise<SeasonRow> {
  const db = getDb();
  const find = () =>
    db
      .select()
      .from(marketSeasons)
      .where(and(eq(marketSeasons.marketId, marketId), eq(marketSeasons.status, 'current')))
      .limit(1);
  const [existing] = await find();
  if (existing) return existing;
  const [created] = await db
    .insert(marketSeasons)
    .values({ marketId, name: defaultSeasonName(seasonToday()), status: 'current', createdBy: userId ?? null })
    .onConflictDoNothing()
    .returning();
  if (created) {
    // Applications sent before the market had a season row belong to it, so
    // category counts and the wait-list line see them.
    await db
      .update(vendorApplications)
      .set({ seasonId: created.id })
      .where(and(eq(vendorApplications.marketId, marketId), isNull(vendorApplications.seasonId)));
    return created;
  }
  const [row] = await find();
  return row;
}

/**
 * The season a new application goes to: next season once the organizer has
 * opened it, otherwise this season. Null when neither is taking applications.
 */
export function applySeason(seasons: MarketSeasons): SeasonView | null {
  if (seasons.upcoming?.window === 'open') return seasons.upcoming;
  if (seasons.current.window === 'open') return seasons.current;
  return null;
}

/** Which of a market's seasons an application row belongs to; a null season is the current one. */
export function seasonOf(seasons: MarketSeasons | undefined, seasonId: string | null): SeasonView | null {
  if (!seasons) return null;
  if (seasonId === null || seasonId === seasons.current.id) return seasons.current;
  if (seasonId === seasons.upcoming?.id) return seasons.upcoming;
  return seasons.past.find((season) => season.id === seasonId) ?? null;
}

/** Approved vendors per product category in one season, for caps. */
export async function approvedByCategory(season: SeasonView): Promise<Record<string, number>> {
  if (!season.id) return {};
  const rows = await getDb()
    .select({ category: vendorApplications.category })
    .from(vendorApplications)
    .where(and(eq(vendorApplications.seasonId, season.id), eq(vendorApplications.status, 'approved')));
  const counts: Record<string, number> = {};
  for (const row of rows) if (row.category) counts[row.category] = (counts[row.category] ?? 0) + 1;
  return counts;
}

/** Position emails, vendor receipts and reordering must use the same visible queue as the desk. */
export async function waitlistRows(ids: string[]) {
  return getDb()
    .select({
      id: vendorApplications.id,
      seasonId: vendorApplications.seasonId,
      waitlistPosition: vendorApplications.waitlistPosition,
      decidedAt: vendorApplications.decidedAt,
      createdAt: vendorApplications.createdAt,
    })
    .from(vendorApplications)
    .innerJoin(vendors, eq(vendors.id, vendorApplications.vendorId))
    .where(and(
      inArray(vendorApplications.seasonId, ids), eq(vendorApplications.status, 'waitlisted'),
      isNull(vendors.suspendedAt), or(isNotNull(vendors.profile), isNotNull(vendorApplications.business)),
    ))
    .orderBy(asc(vendorApplications.createdAt));
}

/** Each wait-listed application's place in line (1 is next), for the given seasons. */
export async function waitlistPlaces(seasonIds: readonly string[]): Promise<Map<string, { place: number; of: number }>> {
  const ids = [...new Set(seasonIds)];
  if (ids.length === 0) return new Map();
  const rows = await waitlistRows(ids);
  const places = new Map<string, { place: number; of: number }>();
  for (const id of ids) {
    const line = waitlistOrder(rows.filter((row) => row.seasonId === id));
    for (const row of line) places.set(row.id, { place: row.place, of: line.length });
  }
  return places;
}

/** Other seasons' questions and answers of one vendor, newest first, for suggestions. */
export async function earlierAnswers(vendorId: string, exceptApplicationId?: string): Promise<{ questions: SeasonQuestion[]; answers: unknown }[]> {
  const rows = await getDb()
    .select({ id: vendorApplications.id, answers: vendorApplications.answers, questions: marketSeasons.questions, published: marketSeasons.publishedForm, submission: vendorApplications.submission })
    .from(vendorApplications)
    .innerJoin(marketSeasons, eq(marketSeasons.id, vendorApplications.seasonId))
    .where(and(eq(vendorApplications.vendorId, vendorId), ne(vendorApplications.answers, {})))
    .orderBy(desc(vendorApplications.updatedAt))
    .limit(40);
  return rows.filter((row) => row.id !== exceptApplicationId).map((row) => ({ questions: row.submission?.questions ?? readQuestions(row.published?.questions ?? row.questions), answers: row.submission?.answers ?? row.answers }));
}
