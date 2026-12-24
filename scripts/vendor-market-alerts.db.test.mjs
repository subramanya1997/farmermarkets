// Offline Bun process, real Postgres migrations and notification delivery.
import { expect, mock, test } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { drizzle } from 'drizzle-orm/pglite';
import { eq } from 'drizzle-orm';
import * as schema from '../src/db/schema.ts';
import { emptyOffer } from '../src/lib/seasonOffer.ts';

const pg = new PGlite({ extensions: { pg_trgm } });
const db = drizzle(pg, { schema });
const area = { lat: 37.3354, lon: -121.888, label: 'San Jose', radius: 25 };
const names = ['existing', 'creekside', 'scheduled', 'far', 'applied', 'draft', 'sold', 'unmanaged', 'hidden'];
const markets = names.map(id => ({
  id, slug: id, name: id, suppress_map: id === 'hidden', location: { lat: id === 'far' ? 39 : 37.33, lon: -121.89 },
}));
mock.module('server-only', () => ({}));
mock.module('../src/lib/compliance.ts', () => ({ runPaperworkReminders: async ({ today }) => ({ today, vendorEmails: 0 }) }));
mock.module('next/cache', () => ({ revalidatePath() {}, revalidateTag() {} }));
mock.module('../src/db/index.ts', () => ({ getDb: () => db, dbSchema: schema }));
mock.module('../src/lib/organizer.ts', () => ({
  organizerPreviewMarket: async () => null,
  canManageMarket: async () => false, canReview: () => false, isAdmin: () => false,
  getPublishedMarket: async () => null, managedMarketIds: async () => [], managersFor: async () => [], revalidateMarket: async () => {},
  getMarketsByIds: async ids => markets.filter(m => ids.includes(m.id)),
}));
mock.module('../src/lib/organizerEmails.ts', () => ({ adminEmails: () => [], escapeHtml: s => s, sendOrganizerEmail: async () => { throw Error('Unexpected email'); } }));
mock.module('../src/lib/posthogServer.ts', () => ({ getPostHogServer: () => null }));

test('nearby in-app alerts baseline open seasons and deliver once per account and season', async () => {
  const oldSecret = process.env.CRON_SECRET;
  try {
    for (const sql of readdirSync('drizzle').filter(f => f.endsWith('.sql')).sort()) {
      await pg.exec(readFileSync('drizzle/' + sql, 'utf8'));
    }
    const { saveVendorMarketAlerts: save, vendorMarketAlertArea: areaFor, runVendorMarketAlerts: run } = await import('../src/lib/vendorMarketAlerts.ts');
    const { notificationsFor, markNotificationsRead, notifyMarketOpenings } = await import('../src/lib/notify.ts');
    const { marketSeasons, marketVendorChecklists: checks, vendorMarketAlerts: alerts } = schema;
    await db.insert(schema.user).values(['vendor', 'owner', 'other'].map(id => ({ id, name: id, email: id + '@example.test', emailVerified: true })));
    await db.insert(schema.marketManagers).values(names.filter(name => name !== 'unmanaged').map(marketId => ({ marketId, userId: 'owner', role: 'owner' })));
    const [vendor] = await db.insert(schema.vendors).values({ userId: 'vendor', slug: 'vendor', name: 'Vendor', unsubscribeToken: 'test' }).returning();
    const future = '2099-03-20';
    const form = { name: 'Spring', applicationsOpenOn: future, applicationsCloseOn: future, endsOn: '2099-04-01', revision: 1,
      offer: { ...emptyOffer(), timezone: 'America/Los_Angeles', dates: [future] } };
    const [creek, draft, scheduled] = await db.insert(marketSeasons).values([
      { marketId: 'creekside', name: 'Creekside', paused: true },
      { marketId: 'draft', name: 'Draft', legacy: false, publishedForm: { ...form, applicationsOpenOn: null } },
      { marketId: 'scheduled', name: 'Spring', legacy: false, publishedForm: form },
      { marketId: 'sold', name: 'Sold out', legacy: false, publishedForm: { ...form,
        offer: { ...form.offer, types: form.offer.types.map(type => ({ ...type, soldOut: [future] })) } } },
    ]).returning();
    await db.insert(schema.vendorApplications).values({ vendorId: vendor.id, marketId: 'applied' });
    await db.insert(schema.seasonApplicationDrafts).values({ vendorId: vendor.id, seasonId: draft.id, draft: { request: { revision: 1 } } });
    expect(await db.select().from(schema.seasonApplicationDrafts)).toHaveLength(1);
    await db.insert(checks).values(['applied', 'draft', 'far', 'hidden'].map(marketId => ({ marketId, settings: { accepting: false } })));
    expect(await run()).toEqual({ subscribers: 0, delivered: 0 });
    await expect(save('vendor', { ...area, radius: 500 })).rejects.toThrow();
    await save('vendor', area);
    expect(await areaFor('vendor')).toEqual({ ...area, lat: 37.34, lon: -121.89 });
    expect(await run()).toEqual({ subscribers: 1, delivered: 0 });
    await db.update(checks).set({ settings: { accepting: true } });
    await db.update(marketSeasons).set({ paused: false }).where(eq(marketSeasons.id, creek.id));
    await save('vendor', area); // An unchanged preference must not reset the baseline.
    const runs = await Promise.all([run(), run()]);
    expect(runs[0].delivered + runs[1].delivered).toBe(1);
    const first = await notificationsFor('vendor');
    expect(first.unread).toBe(1);
    expect(first.items[0].href).toBe('/vendor/markets/apply?market=creekside&season=' + creek.id);
    expect((await notificationsFor('other')).items).toHaveLength(0);
    await markNotificationsRead('vendor');
    expect((await run()).delivered).toBe(0);
    await db.update(marketSeasons).set({ paused: true }).where(eq(marketSeasons.id, creek.id));
    await run();
    await db.update(marketSeasons).set({ paused: false }).where(eq(marketSeasons.id, creek.id));
    expect((await run()).delivered).toBe(0);
    expect((await run({ today: '2099-03-19' })).delivered).toBe(0);
    // In-memory GET, with external paperwork delivery mocked out.
    const { GET } = await import('../src/app/api/cron/paperwork-reminders/route.ts');
    const url = 'https://example.test/api/cron/paperwork-reminders?date=' + future;
    process.env.CRON_SECRET = 'test'.repeat(10);
    expect((await GET(new Request(url))).status).toBe(401);
    const response = await GET(new Request(url, { headers: { Authorization: 'Bearer ' + process.env.CRON_SECRET } }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, today: future, marketAlerts: { subscribers: 1, delivered: 1 } });
    const second = await notificationsFor('vendor');
    expect(second.unread).toBe(1);
    expect(second.items[0].href).toContain('season=' + scheduled.id);
    expect((await run({ today: '2099-03-21' })).delivered).toBe(0);
    const [subscription] = await db.select().from(alerts);
    await save('vendor', null);
    expect(await areaFor('vendor')).toBeNull();
    expect((await run()).subscribers).toBe(0);
    await save('vendor', area);
    expect(await notifyMarketOpenings([{ userId: 'vendor', revision: subscription.revision, marketId: 'test', current: true, seasonId: null,
      deliveryKey: 'stale', title: 'Stale', body: 'Old subscription', href: '/vendor' }])).toBe(0);
    expect((await run({ today: future })).delivered).toBe(0);
    await db.insert(checks).values({ marketId: 'existing', settings: { accepting: false } });
    expect((await run()).delivered).toBe(0);
    await db.update(checks).set({ settings: { accepting: true } });
    expect((await run()).delivered).toBe(1);
    expect((await notificationsFor('vendor')).items[0].href).toBe('/vendor/markets/apply?market=existing');
    // Cross the scheduler's page boundary. Users without vendor rows can still subscribe.
    const people = Array.from({ length: 201 }, (_, i) => ({
      id: 'new-' + i, name: 'Vendor', email: 'new' + i + '@example.test', emailVerified: true,
    }));
    await db.insert(schema.user).values(people);
    const [source] = await db.select().from(alerts);
    await db.insert(alerts).values(people.map(({ id }) => ({
      userId: id, area: source.area, radiusMiles: source.radiusMiles, baseline: source.baseline,
      latHundredths: source.latHundredths, lonHundredths: source.lonHundredths,
    })));
    await db.insert(marketSeasons).values({ marketId: 'existing', name: 'Next', status: 'upcoming' });
    expect(await run()).toEqual({ subscribers: 202, delivered: 202 });
    expect((await run()).delivered).toBe(0);
  } finally {
    if (oldSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = oldSecret;
    await pg.close();
  }
}, 30000);
