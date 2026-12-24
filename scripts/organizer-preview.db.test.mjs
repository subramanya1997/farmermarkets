/** Run the dashboard's server pages and authorization against an isolated market. */
import { expect, mock, test } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { drizzle } from 'drizzle-orm/pglite';
import * as schema from '../src/db/schema.ts';

const pg = new PGlite({ extensions: { pg_trgm } });
const db = drizzle(pg, { schema });
const person = id => ({ id, name: id, email: id + '@example.test', emailVerified: true });
const admin = person('admin');
const owner = person('owner');
const helper = person('helper');
const market = { id: 'one', slug: 'market-one', name: 'Test Market', location: { lat: 35.14, lon: -90.05 } };
const other = { ...market, id: 'two', slug: 'market-two' };
const markets = [market, other];
let previewSlug;
mock.module('server-only', () => ({}));
mock.module('next/cache', () => ({ revalidatePath() {}, revalidateTag() {} }));
mock.module('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: name => name === 'fm_organizer_preview' && previewSlug ? { value: previewSlug } : undefined }),
}));
mock.module('../src/lib/auth.ts', () => ({ getAuth: () => ({ api: { getSession: async () => ({ user: admin }) } }) }));
mock.module('../src/db/index.ts', () => ({ getDb: () => db, dbSchema: schema }));
mock.module('../src/app/api/markets/data.ts', () => ({ marketService: {
  getMarketBySlug: async slug => markets.find(m => m.slug === slug) ?? null,
  getAllMarkets: async () => markets,
} }));
const emails = await import('../src/lib/organizerEmails.ts');
mock.module('../src/lib/organizerEmails.ts', () => ({
  ...emails, adminEmails: () => [admin.email], sendOrganizerEmail: async () => { throw Error('Unexpected email'); },
}));
mock.module('../src/lib/posthogServer.ts', () => ({ getPostHogServer: () => null }));

test('only the verified admin preview opens the selected organizer workspace and exit revokes access', async () => {
  try {
    for (const file of readdirSync('drizzle').filter(f => f.endsWith('.sql')).sort()) {
      await pg.exec(readFileSync('drizzle/' + file, 'utf8'));
    }
    const { canReviewApplications } = await import('../src/lib/applicationAccess.ts');
    const { organizerOverview, OPS_BOT } = await import('../src/lib/organizer.ts');
    const { marketSalesRows } = await import('../src/lib/marketSales.ts');
    const { marketVendorDesk } = await import('../src/lib/vendors.ts');
    const { startNextSeason } = await import('../src/lib/seasons.ts');
    const range = { from: '2026-01-01', to: '2026-12-31' };
    await db.insert(schema.user).values([owner, admin, helper]);
    await db.insert(schema.marketManagers).values([
      ...markets.map(m => ({ marketId: m.id, userId: owner.id, role: 'owner' })),
      { marketId: market.id, userId: helper.id, role: 'helper' },
    ]);
    expect(await marketVendorDesk(admin, market)).toBeNull();
    expect(await marketSalesRows(admin, market, range)).toBeNull();
    expect(await canReviewApplications(admin, 'unclaimed')).toBe(true);
    previewSlug = market.slug;
    expect((await organizerOverview(admin)).map(s => [s.market.id, s.role])).toEqual([[market.id, 'owner']]);
    expect(await canReviewApplications(admin, market.id)).toBe(true);
    expect(await canReviewApplications(admin, other.id)).toBe(false);
    expect(await canReviewApplications(owner, other.id)).toBe(true);
    for (const user of [helper, person('outsider'), OPS_BOT, { ...admin, emailVerified: false }]) {
      expect(await canReviewApplications(user, market.id)).toBe(false);
    }
    for (const section of ['vendors', 'vendors/paperwork', 'season', 'stalls', 'messages', 'reports', 'roster', 'team']) {
      const { default: render } = await import('../src/app/(app)/dashboard/markets/[slug]/' + section + '/page.tsx');
      const page = await render({ params: Promise.resolve({ slug: market.slug }), searchParams: Promise.resolve({}) });
      expect(page).toBeTruthy();
    }
    expect((await startNextSeason(admin, other)).ok).toBe(false);
    expect((await startNextSeason(admin, market)).ok).toBe(true);
    expect((await db.select().from(schema.marketManagers)).some(row => row.userId === admin.id)).toBe(false);
    previewSlug = other.slug;
    expect(await marketVendorDesk(admin, market)).toBeNull();
    expect(await canReviewApplications(admin, other.id)).toBe(true);
    previewSlug = undefined;
    expect((await startNextSeason(admin, other)).ok).toBe(false);
    expect(await marketVendorDesk(admin, other)).toBeNull();
    expect(await organizerOverview(admin)).toEqual([]);
    expect(await marketVendorDesk(owner, market)).not.toBeNull();
  } finally {
    await pg.close();
  }
}, 30000);
