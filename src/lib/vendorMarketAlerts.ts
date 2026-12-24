import 'server-only';
import { randomUUID } from 'node:crypto';
import { eq, gt, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { dbSchema, getDb } from '@/db';
import { getMarketsByIds } from './organizer';
import { checklistsFor } from './vendors';
import { seasonsForMarkets, type SeasonView } from './seasonsData';
import { applicationWindow } from './seasonRules';
import { dayIn, isoDay } from './offeringDays';
import { approximate, discoveryCandidates, intakeStatus, RADII, type DiscoveryOrigin } from './vendorDiscovery';
import { notifyMarketOpenings, type OpeningNotice } from './notify';

const { vendorMarketAlerts: alerts, marketManagers } = dbSchema;
type Subscription = typeof alerts.$inferSelect;
export type MarketAlertArea = DiscoveryOrigin & { radius: number };

const areaSchema = z.object({
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  label: z.string().trim().min(1).max(200),
  radius: z.number().refine(radius => RADII.some(r => r === radius)),
});

function areaOf(row: Subscription): MarketAlertArea {
  return { lat: row.latHundredths / 100, lon: row.lonHundredths / 100, radius: row.radiusMiles, label: row.area };
}

export async function vendorMarketAlertArea(userId: string): Promise<MarketAlertArea | null> {
  const [row] = await getDb().select().from(alerts).where(eq(alerts.userId, userId));
  return row ? areaOf(row) : null;
}

/** Keep the implicit standard form stable when the first application creates its season row. */
function openingKey(season: SeasonView): string {
  const standard = season.status === 'current' && !season.offer && !season.startsOn && !season.endsOn
    && !season.applicationsOpenOn && !season.applicationsCloseOn;
  return 'opening:' + season.marketId + ':' + (standard ? 'standard' : season.id);
}

/** One shared snapshot per run. Use the same checks and market-local dates as discovery. */
async function openMarkets(today?: string) {
  const ids = (await getDb().selectDistinct({ id: marketManagers.marketId }).from(marketManagers)
    .where(inArray(marketManagers.role, ['owner', 'manager']))).map(row => row.id);
  const [markets, seasons, checks] = await Promise.all([getMarketsByIds(ids), seasonsForMarkets(ids), checklistsFor(ids)]);
  const open = new Map<string, SeasonView[]>();
  for (const market of markets) {
    const all = seasons.get(market.id);
    if (!all || checks.get(market.id)?.settings.accepting === false) continue;
    const available: SeasonView[] = [];
    for (const season of [all.upcoming, all.current]) {
      if (!season) continue;
      const day = today ?? (season.offer ? dayIn(season.offer.timezone) : '');
      // A local test may simulate the opening date. Production always uses the live view.
      const view = today ? { ...season, window: applicationWindow(season, today) } : season;
      if (season.offer && season.endsOn && day > season.endsOn) continue;
      if (intakeStatus(true, true, view, day) === 'open') available.push(season);
    }
    if (available.length) open.set(market.id, available);
  }
  const listings = markets.filter(m => open.has(m.id));
  return (area: MarketAlertArea) => discoveryCandidates(listings, '', area)
    .flatMap(({ market, miles }) => miles === null || miles > area.radius ? []
      : (open.get(market.id) ?? []).map(season => ({ market, season, key: openingKey(season) })));
}

/** Trusted server callers supply the authenticated account. Null removes the saved area. */
export async function saveVendorMarketAlerts(userId: string, input: MarketAlertArea | null) {
  const db = getDb();
  if (input === null) {
    await db.delete(alerts).where(eq(alerts.userId, userId));
    return null;
  }
  const parsed = areaSchema.parse(input);
  const area = { ...parsed, ...approximate(parsed) };
  // Repeated saves of the same settings must not swallow a pending opening.
  const current = await vendorMarketAlertArea(userId);
  if (current && current.lat === area.lat && current.lon === area.lon && current.radius === area.radius && current.label === area.label) {
    return current;
  }
  const nearby = await openMarkets();
  const values = {
    area: area.label, radiusMiles: area.radius,
    latHundredths: Math.round(area.lat * 100), lonHundredths: Math.round(area.lon * 100),
    baseline: nearby(area).map(hit => hit.key),
    revision: randomUUID(), updatedAt: new Date(),
  };
  await db.insert(alerts).values({ userId, ...values }).onConflictDoUpdate({ target: alerts.userId, set: values });
  return area;
}

/** Daily in-app only. Never create an application, change a profile or send email. */
export async function runVendorMarketAlerts({ today }: { today?: string } = {}) {
  if (today !== undefined && !isoDay(today)) throw new Error('Invalid alert date');
  const db = getDb();
  const result = { subscribers: 0, delivered: 0 };
  let cursor: string | undefined;
  let nearby: Awaited<ReturnType<typeof openMarkets>> | undefined;
  for (;;) {
    const batch: Subscription[] = await db.select().from(alerts).where(cursor ? gt(alerts.userId, cursor) : undefined)
      .orderBy(alerts.userId).limit(200);
    if (!batch.length) break;
    nearby ??= await openMarkets(today);
    const notices: OpeningNotice[] = [];
    const changes: { account: string; revision: string; keys: string[] }[] = [];
    for (const row of batch) {
      const matches = nearby(areaOf(row));
      const previous = new Set(row.baseline);
      const keys = matches.map(match => match.key);
      if (keys.length !== previous.size || keys.some(key => !previous.has(key))) {
        changes.push({ account: row.userId, revision: row.revision, keys });
      }
      for (const { market, season, key } of matches) {
        if (previous.has(key)) continue;
        const href = '/vendor/markets/apply?market=' + encodeURIComponent(market.slug) + (season.id ? '&season=' + season.id : '');
        notices.push({
          userId: row.userId, revision: row.revision, marketId: market.id, seasonId: season.id,
          current: season.status === 'current', deliveryKey: key, href,
          title: market.name + ' is taking applications',
          body: [season.name, [market.city, market.state].filter(Boolean).join(', '),
            season.applicationsCloseOn && 'Apply by ' + season.applicationsCloseOn].filter(Boolean).join(' · '),
        });
      }
    }
    result.delivered += await notifyMarketOpenings(notices);
    // Advance only after delivery. A retry after a crash is safe via the notification index.
    if (changes.length) {
      await db.execute(sql`
        update ${alerts} as pref set baseline = updated.keys
        from jsonb_to_recordset(${JSON.stringify(changes)}::jsonb) as updated(account text, revision uuid, keys text[])
        where pref.user_id = updated.account and pref.revision = updated.revision
      `);
    }
    result.subscribers += batch.length;
    cursor = batch[batch.length - 1].userId;
    if (batch.length < 200) break;
  }
  return result;
}
