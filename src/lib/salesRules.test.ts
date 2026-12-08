import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applicationsByMonth,
  formatMoney,
  ledgerInRange,
  moneyCell,
  parseMoney,
  parseSalesEntry,
  parseTokenDay,
  pastMarketDays,
  readSalesSettings,
  redemptionsByVendor,
  resolveRange,
  salesByCategory,
  salesByDay,
  salesByVendor,
  salesTotals,
  summarySentences,
  tokenLedger,
  unreportedDay,
  type SaleRow,
} from './salesRules.ts';
import { toCsv } from './vendorRules.ts';
import { crc32, zipStore } from './zipStore.ts';

const TODAY = { from: '2026-12-08', to: '2026-12-08' };

/* ---------------- settings ---------------- */

test('a market with no settings row asks for the total only', () => {
  assert.deepEqual(readSalesSettings(null), { enabled: true, splits: [] });
  assert.deepEqual(readSalesSettings({ enabled: false, splits: ['snap', 'bogus', 'cash'] }), { enabled: false, splits: ['cash', 'snap'] });
  assert.deepEqual(readSalesSettings({ enabled: true, splits: 'nonsense' }), { enabled: true, splits: [] });
});

/* ---------------- money ---------------- */

test('parseMoney reads what people type', () => {
  assert.equal(parseMoney('250'), 25000);
  assert.equal(parseMoney(' $1,234.5 '), 123450);
  assert.equal(parseMoney('.75'), 75);
  assert.equal(parseMoney('40.'), 4000);
  assert.equal(parseMoney(''), null);
  assert.equal(parseMoney(undefined), null);
  assert.equal(parseMoney(12.34), 1234);
  for (const bad of ['-5', '1.234', 'abc', '1e5', '=1+1', '99999999999', -1, Number.NaN, {}]) assert.equal(parseMoney(bad), 'invalid', String(bad));
});

test('money is written without cents when there are none', () => {
  assert.equal(formatMoney(123400), '$1,234');
  assert.equal(formatMoney(123450), '$1,234.50');
  assert.equal(moneyCell(123450), '1234.50');
  assert.equal(moneyCell(null), '');
});

/* ---------------- the entry form ---------------- */

test('a total alone is a complete entry', () => {
  const parsed = parseSalesEntry({ day: '2026-12-05', total: '412.50' }, TODAY);
  assert.ok(parsed.ok);
  assert.equal(parsed.entry.totalCents, 41250);
  assert.equal(parsed.entry.absent, false);
  assert.equal(parsed.entry.splits.cash, null);
});

test('an empty total takes the sum of the split', () => {
  const parsed = parseSalesEntry({ day: '2026-12-05', total: '', cash: '100', snap: '25.50' }, TODAY);
  assert.ok(parsed.ok);
  assert.equal(parsed.entry.totalCents, 12550);
});

test('a split cannot be more than the total', () => {
  const parsed = parseSalesEntry({ day: '2026-12-05', total: '100', cash: '80', card: '30' }, TODAY);
  assert.ok(!parsed.ok);
  assert.equal(parsed.errors[0].path, 'total');
});

test('the form refuses future days, far past days, and missing totals', () => {
  assert.ok(!parseSalesEntry({ day: '2026-12-09', total: '10' }, TODAY).ok);
  assert.ok(!parseSalesEntry({ day: '2024-01-01', total: '10' }, TODAY).ok);
  assert.ok(!parseSalesEntry({ day: '2026-02-30', total: '10' }, TODAY).ok);
  assert.ok(!parseSalesEntry({ day: '2026-12-05' }, TODAY).ok);
  assert.ok(!parseSalesEntry({ day: '2026-12-05', total: '-4' }, TODAY).ok);
  assert.ok(!parseSalesEntry(null, TODAY).ok);
});

test('"I was not there" stores no sales', () => {
  const parsed = parseSalesEntry({ day: '2026-12-05', absent: true, total: '999' }, TODAY);
  assert.ok(parsed.ok);
  assert.equal(parsed.entry.absent, true);
  assert.equal(parsed.entry.totalCents, 0);
});

/* ---------------- which day to ask about ---------------- */

test('the reminder is about the latest market day in the last week', () => {
  // 2026-12-08 is a Tuesday; the Saturday before is the 5th.
  assert.deepEqual(pastMarketDays('2026-12-08', ['saturday'], 2), ['2026-12-05', '2026-11-28']);
  assert.equal(unreportedDay({ today: TODAY, weekdays: ['saturday'], reportedDays: [] }), '2026-12-05');
  assert.equal(unreportedDay({ today: TODAY, weekdays: ['saturday'], reportedDays: ['2026-12-05'] }), null);
  // Approved after that market day: nothing to ask.
  assert.equal(unreportedDay({ today: TODAY, weekdays: ['saturday'], reportedDays: [], approvedOn: '2026-12-07' }), null);
  // No known selling days: never nag.
  assert.equal(unreportedDay({ today: TODAY, weekdays: [], reportedDays: [] }), null);
  // The market day is today somewhere in the US but has not started everywhere yet.
  assert.equal(unreportedDay({ today: { from: '2026-12-04', to: '2026-12-05' }, weekdays: ['saturday'], reportedDays: ['2026-11-28'] }), null);
});

/* ---------------- date ranges ---------------- */

test('reports default to this year so far', () => {
  assert.deepEqual(resolveRange({}, '2026-12-08'), { preset: 'year', from: '2026-01-01', to: '2026-12-08', label: '2026 so far' });
  assert.equal(resolveRange({ range: '30d' }, '2026-12-08').from, '2026-11-09');
  assert.deepEqual(resolveRange({ range: 'last-year' }, '2026-12-08'), { preset: 'last-year', from: '2025-01-01', to: '2025-12-31', label: '2025' });
  assert.equal(resolveRange({ range: 'custom', from: '2026-05-01', to: '2026-10-31' }, '2026-12-08').label, 'May 1, 2026 to Oct 31, 2026');
  // A backwards or unreadable custom range falls back.
  assert.equal(resolveRange({ range: 'custom', from: '2026-10-31', to: '2026-05-01' }, '2026-12-08').preset, 'year');
  assert.equal(resolveRange({ range: "'; drop table" }, '2026-12-08').preset, 'year');
});

/* ---------------- sales reports ---------------- */

const sale = (over: Partial<SaleRow>): SaleRow => ({
  vendorId: 'a',
  vendorName: 'Apple Farm',
  category: 'fresh_produce',
  day: '2026-12-05',
  absent: false,
  totalCents: 10000,
  cashCents: null,
  cardCents: null,
  snapCents: null,
  tokenCents: null,
  incentiveCents: null,
  note: null,
  source: 'vendor',
  ...over,
});

test('sales add up by day, vendor and category, and absences count nothing', () => {
  const rows = [
    sale({ totalCents: 10000, snapCents: 2000 }),
    sale({ day: '2026-11-28', totalCents: 30000 }),
    sale({ vendorId: 'b', vendorName: 'Bread Co', category: 'baked_goods', totalCents: 5000 }),
    sale({ vendorId: 'c', vendorName: 'Away Farm', absent: true, totalCents: 0 }),
  ];
  assert.deepEqual(
    salesByDay(rows).map((row) => [row.day, row.vendors, row.totalCents]),
    [
      ['2026-11-28', 1, 30000],
      ['2026-12-05', 2, 15000],
    ],
  );
  const vendors = salesByVendor(rows);
  assert.deepEqual(vendors.map((row) => [row.vendorName, row.days, row.totalCents, row.averageCents]), [
    ['Apple Farm', 2, 40000, 20000],
    ['Bread Co', 1, 5000, 5000],
  ]);
  assert.deepEqual(salesByCategory(rows), [
    { category: 'fresh_produce', totalCents: 40000, vendors: 1 },
    { category: 'baked_goods', totalCents: 5000, vendors: 1 },
  ]);
  const totals = salesTotals(rows);
  assert.equal(totals.totalCents, 45000);
  assert.equal(totals.snapCents, 2000);
  assert.equal(totals.reports, 3);
});

/* ---------------- the token log ---------------- */

test('the token ledger keeps a running balance, and a range opens on the balance before it', () => {
  const ledger = tokenLedger(
    [
      { day: '2026-11-21', kind: 'snap', issuedCents: 20000, transactions: 12 },
      { day: '2026-11-28', kind: 'snap', issuedCents: 10000, transactions: 6 },
      { day: '2026-11-28', kind: 'match', issuedCents: 5000, transactions: null },
    ],
    [
      { day: '2026-11-21', kind: 'snap', vendorId: 'a', vendorName: 'Apple Farm', redeemedCents: 15000 },
      { day: '2026-11-28', kind: 'snap', vendorId: 'a', vendorName: 'Apple Farm', redeemedCents: 9000 },
      { day: '2026-12-05', kind: 'match', vendorId: null, vendorName: 'Walk-in Honey', redeemedCents: 4000 },
    ],
  );
  assert.deepEqual(ledger.map((row) => [row.day, row.issuedCents, row.redeemedCents, row.balanceCents]), [
    ['2026-11-21', 20000, 15000, 5000],
    ['2026-11-28', 15000, 9000, 11000],
    ['2026-12-05', 0, 4000, 7000],
  ]);
  const part = ledgerInRange(ledger, { from: '2026-11-25', to: '2026-12-31' });
  assert.equal(part.openingCents, 5000);
  assert.equal(part.closingCents, 7000);
  assert.equal(part.issued.snap, 10000);
  assert.equal(part.redeemed.match, 4000);
  assert.equal(part.transactions, 6);
  const none = ledgerInRange(ledger, { from: '2027-01-01', to: '2027-12-31' });
  assert.equal(none.days.length, 0);
  assert.equal(none.closingCents, 7000);
});

test('redemptions group a vendor across days, by account or by name', () => {
  const grouped = redemptionsByVendor([
    { day: '2026-11-21', kind: 'snap', vendorId: 'a', vendorName: 'Apple Farm', redeemedCents: 100 },
    { day: '2026-11-28', kind: 'match', vendorId: 'a', vendorName: 'Apple Farm LLC', redeemedCents: 50 },
    { day: '2026-11-28', kind: 'snap', vendorId: null, vendorName: 'Walk-in Honey', redeemedCents: 300 },
    { day: '2026-12-05', kind: 'snap', vendorId: null, vendorName: 'walk-in honey', redeemedCents: 1 },
  ]);
  assert.deepEqual(grouped.map((row) => [row.vendorName, row.redeemedCents]), [
    ['Walk-in Honey', 301],
    ['Apple Farm', 150],
  ]);
});

test('a booth day drops empty lines and refuses bad ones', () => {
  const parsed = parseTokenDay(
    {
      day: '2026-12-05',
      issued: { snap: { amount: '120', transactions: '9' }, match: { amount: '' }, card: {} },
      redeemed: [
        { vendorId: '11111111-1111-4111-8111-111111111111', vendorName: 'Apple Farm', snap: '40', match: '' },
        { vendorId: null, vendorName: 'Nobody', snap: '', match: '0' },
        { vendorId: null, vendorName: '  Walk-in   Honey ', match: '12.50' },
      ],
    },
    TODAY,
  );
  assert.ok(parsed.ok);
  assert.deepEqual(parsed.value.issues, [{ day: '2026-12-05', kind: 'snap', issuedCents: 12000, transactions: 9 }]);
  assert.deepEqual(parsed.value.redemptions.map((row) => [row.vendorName, row.kind, row.redeemedCents]), [
    ['Apple Farm', 'snap', 4000],
    ['Walk-in Honey', 'match', 1250],
  ]);
  assert.ok(!parseTokenDay({ day: '2026-12-05', redeemed: [{ vendorName: '', snap: '5' }] }, TODAY).ok);
  assert.ok(!parseTokenDay({ day: '2026-12-05', redeemed: [{ vendorName: 'A', snap: '5' }, { vendorName: 'a', match: '5' }] }, TODAY).ok);
  assert.ok(!parseTokenDay({ day: '2026-12-05', issued: { snap: { amount: 'lots' } } }, TODAY).ok);
  assert.ok(!parseTokenDay({ day: '2026-12-25', issued: {} }, TODAY).ok);
  // Saving an empty day is how a day is cleared.
  const cleared = parseTokenDay({ day: '2026-12-05' }, TODAY);
  assert.ok(cleared.ok && cleared.value.issues.length === 0 && cleared.value.redemptions.length === 0);
});

/* ---------------- applications and the summary ---------------- */

test('applications are counted in the month they arrived', () => {
  assert.deepEqual(
    applicationsByMonth([
      { day: '2026-11-03', status: 'approved' },
      { day: '2026-11-20', status: 'denied' },
      { day: '2026-12-01', status: 'pending' },
    ]),
    [
      { month: '2026-11', received: 2, approved: 1, denied: 1, waiting: 0 },
      { month: '2026-12', received: 1, approved: 0, denied: 0, waiting: 1 },
    ],
  );
});

test('the written summary only says what the records support', () => {
  const base = {
    marketName: 'Elm Street Market',
    rangeLabel: '2026 so far',
    vendorsListed: 12,
    vendorsReporting: 0,
    marketDays: 0,
    reportedSalesCents: 0,
    snapIssuedCents: 0,
    snapRedeemedCents: 0,
    matchIssuedCents: 0,
    vendorSnapCents: 0,
    boothShoppers: 0,
    applicationsReceived: 0,
  };
  assert.deepEqual(summarySentences(base), ['Elm Street Market has 12 vendors listed.']);
  const full = summarySentences({ ...base, vendorsReporting: 9, marketDays: 20, reportedSalesCents: 4_520_000, snapIssuedCents: 310_000, matchIssuedCents: 150_000, snapRedeemedCents: 290_000, boothShoppers: 240, applicationsReceived: 3 }).join(' ');
  assert.match(full, /9 vendors reported \$45,200 in sales across 20 market days\./);
  assert.match(full, /handed out \$3,100 in SNAP\/EBT and \$1,500 in matching dollars to 240 shopper visits\./);
  assert.match(full, /Vendors redeemed \$2,900 in SNAP\/EBT\./);
  // Site copy uses no en or em dashes.
  assert.doesNotMatch(full, /[–—]/);
});

/* ---------------- exports ---------------- */

test('CSV cells that look like formulas are defused', () => {
  const csv = toCsv([
    ['Vendor', 'Note'],
    ['=HYPERLINK("http://evil.example","click")', '+1 555 0100'],
    ['@SUM(A1)', '-2+3'],
    ['\tTabbed', 'Plain, with "quotes"'],
  ]);
  const lines = csv.trimEnd().split('\r\n');
  assert.equal(lines[1], `"'=HYPERLINK(""http://evil.example"",""click"")",'+1 555 0100`);
  assert.equal(lines[2], `'@SUM(A1),'-2+3`);
  assert.equal(lines[3], `'\tTabbed,"Plain, with ""quotes"""`);
  // Money cells are plain non-negative decimals, so they are never prefixed.
  assert.equal(toCsv([[moneyCell(123450)]]), '1234.50\r\n');
});

test('the zip holds every file, stored, with a valid checksum', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const zip = zipStore(
    [
      { name: 'roster.csv', data: 'Vendor\r\nApple Farm\r\n' },
      { name: '../README.txt', data: 'hello' },
    ],
    new Date('2026-12-08T12:00:00Z'),
  );
  const view = new DataView(zip.buffer);
  assert.equal(view.getUint32(0, true), 0x04034b50);
  // End of central directory: two entries.
  const end = zip.length - 22;
  assert.equal(view.getUint32(end, true), 0x06054b50);
  assert.equal(view.getUint16(end + 10, true), 2);
  const text = new TextDecoder().decode(zip);
  assert.ok(text.includes('roster.csv'));
  assert.ok(text.includes('README.txt'));
  // A path can never climb out of the archive.
  assert.ok(!text.includes('../'));
  assert.ok(text.includes('Apple Farm'));
});
