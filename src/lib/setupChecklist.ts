/**
 * The setup checklist on a claimed market's dashboard: a few first steps
 * with progress, each one tap away, collapsed if previously dismissed.
 *
 * A step is done when the thing itself exists (a photo, an invitation, a
 * teammate), or when the organizer said so (the listing looks right, the
 * apply link was shared). Nothing here is required: it is a guide.
 */
import 'server-only';
import { and, count, eq, gt, inArray } from 'drizzle-orm';
import { dbSchema, getDb } from '@/db';
import type { MarketRole } from './marketRoles';
import type { MarketSettings } from './marketSettings';
import { checklistsFor } from './vendors';
import { seasonView, type SeasonView } from './seasonsData';

const { marketManagers, marketTeamInvites, marketVendorInvites, vendorApplications, marketSeasons } = dbSchema;

export type SetupStepKey = 'listing' | 'photo' | 'team';

/** Only status and routing information. Never serialize the season editor on Home. */
export type HomeSeason = Pick<SeasonView, 'name' | 'id' | 'window' | 'paused' | 'privateDraft' | 'applicationsOpenOn'> & {
  next: boolean;
  hasDates: boolean;
  draft: boolean;
  published: boolean;
};

export interface SetupChecklist {
  steps: { key: SetupStepKey; done: boolean }[];
  collapsed: boolean;
  accepting: boolean;
  shared: boolean;
  season: HomeSeason | null;
}

interface SetupMarket {
  market: { id: string };
  role: MarketRole | null;
  awaitingClaim: boolean;
  lastApprovedAt: Date | null;
  photos: { live: number; waiting: number };
}

async function countsBy(table: 'team' | 'teamInvites' | 'vendorInvites' | 'applications', ids: string[]): Promise<Map<string, number>> {
  const db = getDb();
  const rows =
    table === 'team'
      ? await db.select({ id: marketManagers.marketId, n: count() }).from(marketManagers).where(inArray(marketManagers.marketId, ids)).groupBy(marketManagers.marketId)
      : table === 'teamInvites'
        ? await db
            .select({ id: marketTeamInvites.marketId, n: count() })
            .from(marketTeamInvites)
            .where(and(inArray(marketTeamInvites.marketId, ids), eq(marketTeamInvites.status, 'pending')))
            .groupBy(marketTeamInvites.marketId)
        : table === 'vendorInvites'
          ? await db
              .select({ id: marketVendorInvites.marketId, n: count() })
              .from(marketVendorInvites)
              .where(and(
                inArray(marketVendorInvites.marketId, ids),
                inArray(marketVendorInvites.status, ['invited', 'accepted']),
                gt(marketVendorInvites.sendCount, 0),
              ))
              .groupBy(marketVendorInvites.marketId)
          : await db
              .select({ id: vendorApplications.marketId, n: count() })
              .from(vendorApplications)
              .where(inArray(vendorApplications.marketId, ids))
              .groupBy(vendorApplications.marketId);
  return new Map(rows.map((row) => [row.id, row.n]));
}

/** Keep intake status available even after all of the optional setup steps are complete. */
export async function setupChecklists(summaries: readonly SetupMarket[], settings: ReadonlyMap<string, MarketSettings>): Promise<Map<string, SetupChecklist>> {
  const eligible = summaries.filter((summary) => !summary.awaitingClaim && (summary.role === 'owner' || summary.role === 'manager'));
  const result = new Map<string, SetupChecklist>();
  if (eligible.length === 0) return result;
  const ids = eligible.map((summary) => summary.market.id);
  const [checklists, team, teamInvites, vendorInvites, applications, seasons] = await Promise.all([
    checklistsFor(ids),
    countsBy('team', ids),
    countsBy('teamInvites', ids),
    countsBy('vendorInvites', ids),
    countsBy('applications', ids),
    getDb().select().from(marketSeasons).where(and(
      inArray(marketSeasons.marketId, ids),
      inArray(marketSeasons.status, ['current', 'upcoming']),
    )),
  ]);
  for (const summary of eligible) {
    const id = summary.market.id;
    const flags = settings.get(id);
    const steps: SetupChecklist['steps'] = [
      { key: 'listing', done: Boolean(flags?.setupListingCheckedAt || summary.lastApprovedAt) },
      { key: 'photo', done: summary.photos.live + summary.photos.waiting > 0 },
      ...(summary.role === 'owner' ? [{ key: 'team' as const, done: (team.get(id) ?? 0) > 1 || (teamInvites.get(id) ?? 0) > 0 }] : []),
    ];
    const shared = Boolean(flags?.setupLinkSharedAt || vendorInvites.get(id) || applications.get(id));
    // Once a next season exists, point setup at it. Do not share a fallback
    // current-season link while the organizer is working on next season.
    const row = seasons.find(s => s.marketId === id && s.status === 'upcoming') ?? seasons.find(s => s.marketId === id);
    const view = row && seasonView(row);
    result.set(id, {
      steps,
      collapsed: Boolean(flags?.setupDismissedAt || shared),
      accepting: checklists.get(id)?.settings.accepting ?? true,
      shared,
      season: row && view ? {
        id: row.id, name: view.name, window: view.window, paused: view.paused,
        privateDraft: view.privateDraft, applicationsOpenOn: view.applicationsOpenOn,
        next: row.status === 'upcoming', hasDates: Boolean(row.startsOn && row.endsOn),
        draft: Boolean(view.privateDraft || (row.offerDraft && !row.publishedForm)),
        published: Boolean(row.publishedForm),
      } : null,
    });
  }
  return result;
}
