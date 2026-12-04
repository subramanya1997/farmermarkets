// @ts-expect-error Bun's test module is available to the configured test runner,
// but this project intentionally does not add Bun's globals to production types.
import { afterAll, beforeAll, expect, mock, test } from 'bun:test';
import { buildBotStats } from '@/lib/botStats';

const TOKEN = 'test-token-that-is-at-least-32-characters-long';

class DatabaseUnavailableError extends Error {}
let databaseDown = false;

// The route runs for real; only the database is replaced.
mock.module('server-only', () => ({}));
mock.module('@/db', () => ({ DatabaseUnavailableError }));
mock.module('@/lib/botStatsServer', () => ({
  collectBotStats: async () => {
    if (databaseDown) throw new DatabaseUnavailableError();
    return buildBotStats({
      asOf: new Date('2026-12-03T12:00:00Z'),
      operatorAccounts: 12,
      claimsPending: 2,
      claimsApproved: 9,
      claimedMarkets: [
        { slug: 'older-market', name: 'Older Market', city: 'Austin', state: 'Texas', claimedAt: new Date('2026-11-01T10:00:00Z') },
        { slug: 'newer-market', name: 'Newer Market', city: null, state: 'Ohio', claimedAt: '2026-11-20T10:00:00Z' },
      ],
      listingEdits: { submitted: 15, pending: 1, approved: 13 },
      vendors: { accounts: 5, waitlisted: 2, activeListings: 4 },
      lastGovernmentRefreshAt: '2026-12-01T08:00:00.000Z',
    });
  },
}));

const { GET } = await import('./route');

const call = (authorization?: string) =>
  GET(new Request('http://localhost/api/bot/stats', { headers: authorization ? { authorization } : {} }));

const previousToken = process.env.ORGANIZER_BOT_TOKEN;
beforeAll(() => {
  process.env.ORGANIZER_BOT_TOKEN = TOKEN;
});
afterAll(() => {
  if (previousToken === undefined) delete process.env.ORGANIZER_BOT_TOKEN;
  else process.env.ORGANIZER_BOT_TOKEN = previousToken;
});

test('401 without a token, with a wrong token, and with the wrong scheme', async () => {
  for (const header of [undefined, 'Bearer not-the-token-not-the-token-not-the-token', `Basic ${TOKEN}`]) {
    const response = await call(header);
    expect(response.status).toBe(401);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ error: 'Unauthorized' });
  }
});

test('200 with the token: the documented shape, never cached', async () => {
  const response = await call(`Bearer ${TOKEN}`);
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(await response.json()).toEqual({
    asOf: '2026-12-03T12:00:00.000Z',
    operators: {
      accountsTotal: 12,
      marketsClaimedTotal: 2,
      claimsPending: 2,
      claimsApproved: 9,
      claimedMarkets: [
        { slug: 'newer-market', name: 'Newer Market', city: '', state: 'Ohio', claimedAt: '2026-11-20T10:00:00.000Z' },
        { slug: 'older-market', name: 'Older Market', city: 'Austin', state: 'Texas', claimedAt: '2026-11-01T10:00:00.000Z' },
      ],
    },
    listingEdits: { submittedTotal: 15, pendingReview: 1, approvedTotal: 13 },
    vendors: { accountsTotal: 5, waitlistedTotal: 2, activeListingsTotal: 4 },
    dataFreshness: { lastGovernmentRefreshAt: '2026-12-01T08:00:00.000Z' },
  });
});

test('503 when the database is unavailable', async () => {
  databaseDown = true;
  try {
    const response = await call(`Bearer ${TOKEN}`);
    expect(response.status).toBe(503);
    expect(response.headers.get('cache-control')).toBe('no-store');
  } finally {
    databaseDown = false;
  }
});

test('a missing refresh date is null, not a guess', () => {
  const stats = buildBotStats({
    asOf: new Date('2026-12-03T12:00:00Z'),
    operatorAccounts: 0,
    claimsPending: 0,
    claimsApproved: 0,
    claimedMarkets: [],
    listingEdits: { submitted: 0, pending: 0, approved: 0 },
    vendors: { accounts: 0, waitlisted: 0, activeListings: 0 },
    lastGovernmentRefreshAt: 'not a date',
  });
  expect(stats.dataFreshness.lastGovernmentRefreshAt).toBeNull();
  expect(stats.operators.marketsClaimedTotal).toBe(0);
});
