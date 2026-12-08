/**
 * Who can read a vendor's sales, checked against a real database: the
 * functions in src/lib/marketSales.ts run unchanged, with real rows.
 *
 * It writes test rows (and removes them), so it only runs when asked, and
 * only against the host you name:
 *
 *   RUN_SALES_DB_TESTS=1 SALES_DB_TEST_HOST=<dev branch host fragment> bun run test:sales:db
 *
 * `DATABASE_URL` must contain SALES_DB_TEST_HOST. Never point it at production.
 */
// @ts-expect-error Bun's test module is available to the configured test runner,
// but this project intentionally does not add Bun's globals to production types.
import { afterAll, beforeAll, expect, mock, test } from 'bun:test';
import { randomBytes, randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';

mock.module('server-only', () => ({}));

const host = process.env.SALES_DB_TEST_HOST ?? '';
const enabled = process.env.RUN_SALES_DB_TESTS === '1' && host.length > 5 && (process.env.DATABASE_URL ?? '').includes(host);
const run = enabled ? test : test.skip;

const tag = randomBytes(4).toString('hex');
const M1 = { id: `test-sales-${tag}-one`, slug: `test-sales-${tag}-one`, name: 'Test Market One' };
const M2 = { id: `test-sales-${tag}-two`, slug: `test-sales-${tag}-two`, name: 'Test Market Two' };
const person = (key: string) => ({ id: `test-sales-${tag}-${key}`, name: `Test ${key}`, email: `test-sales-${tag}-${key}@example.test`, emailVerified: true });
const vendorA = person('vendor-a');
const vendorB = person('vendor-b');
const manager1 = person('manager-1');
const manager2 = person('manager-2');
const stranger = person('stranger');
const people = [vendorA, vendorB, manager1, manager2, stranger];
const vendorIdA = randomUUID();
const vendorIdB = randomUUID();
const TODAY = { from: '2026-12-08', to: '2026-12-08' };
const RANGE = { preset: 'all' as const, from: '2000-01-01', to: '2026-12-31', label: 'All time' };

type Sales = typeof import('./marketSales');
type Db = typeof import('@/db');
let sales: Sales;
let db: ReturnType<Db['getDb']>;
let schema: Db['dbSchema'];
// The reports read the vendor desk, which wants a full market record; these two fields are all it uses.
const full = (market: typeof M1) => market as unknown as Parameters<Sales['marketReports']>[1];

beforeAll(async () => {
  if (!enabled) return;
  // No admins during the test: an admin may open any market, which is not what is being checked.
  process.env.ADMIN_EMAILS = '';
  sales = await import('./marketSales');
  const database = await import('@/db');
  db = database.getDb();
  schema = database.dbSchema;
  const profile = (name: string) => ({ name, products: ['fresh_produce'], items: [], social_profiles: [], photos: [] });
  await db.insert(schema.user).values(people);
  await db.insert(schema.vendors).values([
    { id: vendorIdA, userId: vendorA.id, slug: `test-sales-${tag}-a`, name: 'Vendor A', profile: profile('Vendor A'), status: 'approved', unsubscribeToken: `test-sales-${tag}-a` },
    { id: vendorIdB, userId: vendorB.id, slug: `test-sales-${tag}-b`, name: 'Vendor B', profile: profile('Vendor B'), status: 'approved', unsubscribeToken: `test-sales-${tag}-b` },
  ]);
  await db.insert(schema.vendorApplications).values([
    { vendorId: vendorIdA, marketId: M1.id, status: 'approved', days: ['saturday'] },
    { vendorId: vendorIdB, marketId: M1.id, status: 'approved', days: ['saturday'] },
    { vendorId: vendorIdB, marketId: M2.id, status: 'approved', days: ['sunday'] },
  ]);
  await db.insert(schema.marketManagers).values([
    { userId: manager1.id, marketId: M1.id },
    { userId: manager2.id, marketId: M2.id },
  ]);
});

afterAll(async () => {
  if (!enabled) return;
  const markets = [M1.id, M2.id];
  await db.delete(schema.marketTokenIssues).where(inArray(schema.marketTokenIssues.marketId, markets));
  await db.delete(schema.marketTokenRedemptions).where(inArray(schema.marketTokenRedemptions.marketId, markets));
  await db.delete(schema.marketSalesSettings).where(inArray(schema.marketSalesSettings.marketId, markets));
  await db.delete(schema.marketManagers).where(inArray(schema.marketManagers.marketId, markets));
  // Vendors, applications and sales entries go with their accounts.
  await db.delete(schema.user).where(inArray(schema.user.id, people.map((row) => row.id)));
});

run('a vendor reports sales where they are listed, and nowhere else', async () => {
  expect((await sales.saveSalesReport(vendorA, M1, { day: '2026-12-05', total: '412.50' }, TODAY)).ok).toBe(true);
  expect((await sales.saveSalesReport(vendorB, M1, { day: '2026-12-05', total: '90' }, TODAY)).ok).toBe(true);
  expect((await sales.saveSalesReport(vendorB, M2, { day: '2026-12-06', total: '75' }, TODAY)).ok).toBe(true);
  // Vendor A is not listed at market two.
  expect((await sales.saveSalesReport(vendorA, M2, { day: '2026-12-06', total: '10' }, TODAY)).ok).toBe(false);
  // Someone with no vendor page at all.
  expect((await sales.saveSalesReport(stranger, M1, { day: '2026-12-05', total: '10' }, TODAY)).ok).toBe(false);
  // The same day again replaces the entry instead of adding one.
  expect((await sales.saveSalesReport(vendorA, M1, { day: '2026-12-05', total: '400' }, TODAY)).ok).toBe(true);
  const mine = await sales.ownSalesReports(vendorA);
  expect(mine.map((row) => [row.marketId, row.day, row.totalCents])).toEqual([[M1.id, '2026-12-05', 40000]]);
});

run('another vendor gets nothing of yours', async () => {
  const theirs = await sales.ownSalesReports(vendorB);
  expect(theirs.length).toBe(2);
  expect(theirs.every((row) => row.vendorId === vendorIdB)).toBe(true);
  expect(await sales.ownSalesReports(stranger)).toEqual([]);

  // Vendor B is listed at the same market, and still cannot read it as a market or remove A's entry.
  expect(await sales.marketSalesRows(vendorB, M1, RANGE)).toBeNull();
  expect(await sales.marketReports(vendorB, full(M1), RANGE)).toBeNull();
  expect(await sales.marketCsv(vendorB, full(M1), 'sales', RANGE)).toBeNull();
  expect(await sales.vendorSalesAtMarket(vendorB, M1, vendorIdA)).toBeNull();
  const [entry] = await sales.ownSalesReports(vendorA);
  expect((await sales.deleteSalesReport(vendorB, entry.id)).ok).toBe(false);
  expect((await sales.ownSalesReports(vendorA)).length).toBe(1);
});

run('a manager of a different market gets nothing', async () => {
  expect(await sales.marketSalesRows(manager2, M1, RANGE)).toBeNull();
  expect(await sales.marketReports(manager2, full(M1), RANGE)).toBeNull();
  for (const table of sales.CSV_TABLES) expect(await sales.marketCsv(manager2, full(M1), table, RANGE)).toBeNull();
  expect(await sales.marketExportZip(manager2, full(M1), '2026-12-08')).toBeNull();
  expect(await sales.vendorSalesAtMarket(manager2, M1, vendorIdA)).toBeNull();
  expect(await sales.tokenDay(manager2, M1, '2026-12-05', [])).toBeNull();
  expect((await sales.saveTokenDay(manager2, M1, { day: '2026-12-05', issued: { snap: { amount: '50' } } }, TODAY)).ok).toBe(false);
  expect((await sales.saveSalesForVendor(manager2, M1, vendorIdA, { day: '2026-12-05', total: '1' }, TODAY)).ok).toBe(false);
  expect((await sales.saveSalesSettings(manager2, M1, { enabled: false, splits: [] })).ok).toBe(false);

  // Their own market shows only what was reported there: vendor B's Sunday, never vendor A's Saturday.
  const own = await sales.marketSalesRows(manager2, M2, RANGE);
  expect(own?.map((row) => [row.vendorName, row.day, row.totalCents])).toEqual([['Vendor B', '2026-12-06', 7500]]);
  // And a manager cannot type in sales for a vendor who is not listed at their market.
  expect((await sales.saveSalesForVendor(manager2, M2, vendorIdA, { day: '2026-12-06', total: '1' }, TODAY)).ok).toBe(false);
  // Nothing they tried changed market one.
  const untouched = await db.select().from(schema.vendorSalesReports).where(eq(schema.vendorSalesReports.marketId, M1.id));
  expect(untouched.map((row) => row.totalCents).sort()).toEqual([40000, 9000].sort());
});

run('the market sees its own vendors, keeps a token balance and exports it', async () => {
  const rows = await sales.marketSalesRows(manager1, M1, RANGE);
  expect(rows?.map((row) => [row.vendorName, row.totalCents]).sort()).toEqual([
    ['Vendor A', 40000],
    ['Vendor B', 9000],
  ]);

  const saved = await sales.saveTokenDay(
    manager1,
    M1,
    {
      day: '2026-12-05',
      issued: { snap: { amount: '200', transactions: '14' }, match: { amount: '100' } },
      redeemed: [
        { vendorId: vendorIdA, vendorName: 'Vendor A', snap: '120', match: '40' },
        // An id from a vendor who never applied here is kept by name only.
        { vendorId: randomUUID(), vendorName: 'Walk-in Honey', snap: '30' },
      ],
    },
    TODAY,
  );
  expect(saved.ok).toBe(true);
  const reports = await sales.marketReports(manager1, full(M1), RANGE);
  expect(reports).not.toBeNull();
  expect(reports!.tokens.summary.issuedCents).toBe(30000);
  expect(reports!.tokens.summary.redeemedCents).toBe(19000);
  expect(reports!.tokens.summary.closingCents).toBe(11000);
  expect(reports!.tokens.redemptions.find((row) => row.vendorName === 'Walk-in Honey')?.vendorId).toBeNull();
  expect(reports!.summary.reportedSalesCents).toBe(49000);
  expect(reports!.summary.snapRedeemedCents).toBe(15000);
  expect(reports!.roster.map((row) => row.name).sort()).toEqual(['Vendor A', 'Vendor B']);
  expect(reports!.roster[0].email).toContain('@example.test');

  // Saving the day again replaces it; an empty day clears it.
  await sales.saveTokenDay(manager1, M1, { day: '2026-12-05', issued: { snap: { amount: '50' } } }, TODAY);
  expect((await sales.marketReports(manager1, full(M1), RANGE))!.tokens.summary.closingCents).toBe(5000);

  const csv = await sales.marketCsv(manager1, full(M1), 'sales', RANGE);
  expect(csv?.csv).toContain('2026-12-05,Vendor A,Fruits and vegetables,yes,400.00');
  const zip = await sales.marketExportZip(manager1, full(M1), '2026-12-08');
  expect(zip?.filename).toBe('test-market-one-export-2026-12-08.zip');
  expect(zip!.zip.length).toBeGreaterThan(500);
});

run('a market can turn reporting off', async () => {
  expect((await sales.saveSalesSettings(manager1, M1, { enabled: false, splits: [] })).ok).toBe(true);
  expect((await sales.saveSalesReport(vendorA, M1, { day: '2026-12-05', total: '1' }, TODAY)).ok).toBe(false);
  expect((await sales.saveSalesSettings(manager1, M1, { enabled: true, splits: ['snap', 'cash'] })).ok).toBe(true);
  expect(await sales.getSalesSettings(M1.id)).toEqual({ enabled: true, splits: ['cash', 'snap'] });
  expect((await sales.saveSalesReport(vendorA, M1, { day: '2026-12-05', total: '400', snap: '60' }, TODAY)).ok).toBe(true);
});
