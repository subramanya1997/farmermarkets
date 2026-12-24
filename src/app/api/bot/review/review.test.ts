// @ts-expect-error Bun's test module is available to the configured test runner,
// but this project intentionally does not add Bun's globals to production types.
import { afterAll, beforeAll, beforeEach, expect, mock, test } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '@/db/schema';
import * as marketData from '@/app/api/markets/data';

/**
 * The three review-bot routes, run for real against an in-memory Postgres
 * with the repo's own migrations. Only the edges are replaced: the market
 * dataset, outgoing email, Blob storage, and Next's request-scoped APIs.
 */

const TOKEN = 'test-token-that-is-at-least-32-characters-long';
process.env.ORGANIZER_BOT_TOKEN = TOKEN;
process.env.ADMIN_EMAILS = 'admin@example.test';

class DatabaseUnavailableError extends Error {}
let databaseDown = false;
const client = new PGlite({ extensions: { pg_trgm } });
const db = Object.assign(drizzle(client, { schema }), {
  // neon-http's batch; the queries run one after another here.
  batch: async (queries: PromiseLike<unknown>[]) => {
    const results = [];
    for (const query of queries) results.push(await query);
    return results;
  },
});

const sent: { to: string; subject: string; text: string }[] = [];
const deletedBlobs: string[] = [];
const market = (id: string, slug: string, name: string) => ({ id, slug, name, city: 'Austin', state: 'Texas', websites: ['https://river.example'] });
const MARKETS = [market('m1', 'river-market', 'River Market'), market('m2', 'hill-market', 'Hill Market')];

mock.module('server-only', () => ({}));
mock.module('@/db', () => ({ DatabaseUnavailableError, dbSchema: schema, getDb: () => { if (databaseDown) throw new DatabaseUnavailableError(); return db; } }));
mock.module('next/cache', () => ({ revalidatePath: () => {}, revalidateTag: () => {}, unstable_cache: (fn: unknown) => fn }));
mock.module('next/headers', () => ({
  cookies: async () => { throw new Error('the bot API must not read a session'); },
  headers: async () => { throw new Error('the bot API must not read a session'); },
}));
mock.module('@/lib/auth', () => ({ getAuth: () => { throw new Error('the bot API must not read a session'); } }));
mock.module('@/lib/posthogServer', () => ({ getPostHogServer: () => null }));
const geoIndex = await import('@/lib/geoIndex');
mock.module('@/lib/geoIndex', () => ({ ...geoIndex, getCityForMarketSlug: async () => null }));
const blob = await import('@vercel/blob');
mock.module('@vercel/blob', () => ({ ...blob, del: async (urls: string | string[]) => void deletedBlobs.push(...[urls].flat()), put: async () => ({}) }));
mock.module('@/app/api/markets/data', () => ({
  ...marketData,
  marketService: {
    getAllMarkets: async () => MARKETS,
    getBotMarkets: async () => [],
    getMarketBySlug: async (slug: string) => MARKETS.find((row) => row.slug === slug) ?? null,
  },
}));
const emails = await import('@/lib/organizerEmails');
mock.module('@/lib/organizerEmails', () => ({
  ...emails,
  sendOrganizerEmail: async (to: string | string[], content: { subject: string; text: string }) => {
    for (const address of [to].flat()) sent.push({ to: address, subject: content.subject, text: content.text });
    return true;
  },
}));

const queueRoute = await import('../review-queue/route');
const decideRoute = await import('./decide/route');
const refreshRoute = await import('../data-refresh/route');

interface Item {
  id: string;
  kind: string;
  created_at: string;
  market: { slug: string; name: string } | null;
  vendor: { name: string; email: string } | null;
  submitted_by: { email: string } | null;
  can_approve: boolean;
  can_deny: boolean;
  blocked_reason: string | null;
  detail: Record<string, unknown>;
}

const auth = { authorization: `Bearer ${TOKEN}` };
const getQueue = (headers: Record<string, string> = auth) => queueRoute.GET(new Request('http://localhost/api/bot/review-queue', { headers }));
const post = (body: unknown, headers: Record<string, string> = auth) =>
  decideRoute.POST(new Request('http://localhost/api/bot/review/decide', { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) }));
async function decide(body: Record<string, unknown>) {
  const response = await post(body);
  return { status: response.status, body: await response.json() };
}
async function queue(): Promise<{ total: number; counts: Record<string, number>; items: Item[] }> {
  const response = await getQueue();
  expect(response.status).toBe(200);
  return response.json();
}
async function waiting(kind: string): Promise<Item> {
  const item = (await queue()).items.find((row) => row.kind === kind);
  if (!item) throw new Error(`no ${kind} is waiting`);
  return item;
}
const audit = () => db.select().from(schema.botActions).where(eq(schema.botActions.action, 'review_decision'));
const bell = (userId: string) => db.select().from(schema.notifications).where(eq(schema.notifications.userId, userId));

/* What the tests put in the queue. */

const PHOTO = (path: string) => `https://store.public.blob.vercel-storage.com/${path}`;
async function addUser(id: string) {
  await db.insert(schema.user).values({ id, name: `Name ${id}`, email: `${id}@example.test`, emailVerified: true });
  return id;
}
async function addClaim(userId: string) {
  const [row] = await db.insert(schema.marketClaims).values({ userId, marketId: 'm1', role: 'manager', message: 'I run it' }).returning();
  return row;
}
async function addChange(userId: string) {
  const [row] = await db.insert(schema.marketChangeRequests).values({ userId, marketId: 'm1', changes: { about: { description: 'New words' } } }).returning();
  return row;
}
async function addPhoto(userId: string, name = 'a.jpg') {
  const [row] = await db.insert(schema.marketPhotos).values({ marketId: 'm1', uploadedBy: userId, blobUrl: PHOTO(`markets/m1/${name}`), pathname: `markets/m1/${name}`, alt: 'Stalls' }).returning();
  return row;
}
async function addBotRequest(action: string, details: Record<string, unknown> = {}) {
  const [row] = await db.insert(schema.botActions).values({ action, marketId: 'm1', note: 'The operator asked by email', operatorEmail: 'op@example.test', details, status: 'pending' }).returning();
  return row;
}
async function addLegacyClaim() {
  const [row] = await db.insert(schema.submissions).values({ type: 'claim', payload: { name: 'Pat', message: 'My market' }, email: 'pat@example.test' }).returning();
  return row;
}
const profile = (name: string) => ({ name, products: ['honey'], items: ['comb honey'], description: 'Bees', social_profiles: [], photos: [{ url: PHOTO('vendors/v/a.jpg'), pathname: 'vendors/v/a.jpg' }] });
async function addVendor(userId: string, state: 'pending' | 'approved', submittedAt = new Date('2026-12-01T10:00:00Z')) {
  const live = state === 'approved';
  const [row] = await db.insert(schema.vendors).values({
    userId, slug: `slug-${userId}`, name: 'Bee Farm', status: state, submittedAt,
    profile: live ? profile('Bee Farm') : null, proposed: live ? null : profile('Bee Farm'), unsubscribeToken: `token-${userId}`,
  }).returning();
  return row;
}
async function addApplication(vendorId: string, marketId = 'm1') {
  const [row] = await db.insert(schema.vendorApplications).values({ vendorId, marketId, days: ['saturday'], message: 'Hello' }).returning();
  return row;
}
async function addDocument(vendorId: string, applicationId: string, label = 'Insurance') {
  const [document] = await db.insert(schema.vendorDocuments).values({ vendorId, label, pathname: `docs/${crypto.randomUUID()}`, contentType: 'application/pdf', size: 1200, expiresOn: '2030-01-01' }).returning();
  const [row] = await db.insert(schema.vendorDocumentSubmissions).values({ applicationId, requirementKey: 'liability-insurance', documentId: document.id }).returning();
  return row;
}

beforeAll(async () => {
  await migrate(db, { migrationsFolder: 'drizzle' });
}, 60_000);
afterAll(() => client.close());
beforeEach(async () => {
  sent.length = 0;
  deletedBlobs.length = 0;
  await client.exec('truncate "user", submissions, bot_actions, market_overrides, market_photos, notifications, market_vendor_checklists cascade');
});

test('401 without the token on all three, never cached', async () => {
  for (const headers of [{}, { authorization: 'Bearer not-the-token-not-the-token-not-the-token' }] as Record<string, string>[]) {
    const responses = [
      await getQueue(headers),
      await post({ kind: 'claim', id: crypto.randomUUID(), approve: true }, headers),
      await refreshRoute.GET(new Request('http://localhost/api/bot/data-refresh', { headers })),
    ];
    for (const response of responses) {
      expect(response.status).toBe(401);
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(await response.json()).toEqual({ error: 'Unauthorized' });
    }
  }
});

test('400 on a bad kind and other bad bodies, 404 for an unknown item, 503 without a database', async () => {
  const id = crypto.randomUUID();
  const badKind = await decide({ kind: 'vendor', id, approve: true });
  expect(badKind.status).toBe(400);
  expect(badKind.body.issues[0].path).toBe('kind');
  expect((await post('not json')).status).toBe(400);
  expect((await decide({ kind: 'claim', id: 'nope', approve: true })).body.issues[0].path).toBe('id');
  expect((await decide({ kind: 'claim', id })).body.issues[0].path).toBe('approve');
  expect((await decide({ kind: 'vendor_document', id, approve: false })).body.issues[0].path).toBe('note');
  expect((await decide({ kind: 'legacy_claim', id, approve: false })).body.issues[0].path).toBe('approve');
  expect((await decide({ kind: 'claim', id, approve: true })).status).toBe(404);
  databaseDown = true;
  try {
    expect((await getQueue()).status).toBe(503);
    expect((await decide({ kind: 'claim', id, approve: true })).status).toBe(503);
  } finally {
    databaseDown = false;
  }
});

test('the queue lists every kind with what is needed to judge it', async () => {
  const operator = await addUser('operator');
  const seller = await addUser('seller');
  const approved = await addUser('approved');
  await addClaim(operator);
  await addChange(operator);
  await addPhoto(operator);
  await addBotRequest('remove_listing');
  await addLegacyClaim();
  const pendingVendor = await addVendor(seller, 'pending');
  await addApplication(pendingVendor.id, 'm2');
  const liveVendor = await addVendor(approved, 'approved');
  const application = await addApplication(liveVendor.id);
  await addDocument(liveVendor.id, application.id);

  const response = await getQueue();
  expect(response.headers.get('cache-control')).toBe('no-store');
  const body = await response.json();
  expect(body.counts).toEqual({ claim: 1, change: 1, photo: 1, bot_request: 1, legacy_claim: 1, vendor_profile: 1, vendor_application: 1, vendor_document: 1 });
  expect(body.total).toBe(8);
  const item = (kind: string): Item => body.items.find((row: Item) => row.kind === kind);

  expect(item('claim').market).toMatchObject({ slug: 'river-market', name: 'River Market' });
  expect(item('claim').submitted_by!.email).toBe('operator@example.test');
  expect((item('claim').detail.change_ids as string[]).length).toBe(1);
  expect(item('change').detail.diff).toEqual([{ path: 'about.description', old: null, new: 'New words' }]);
  expect(item('change').can_approve).toBe(false);
  expect(item('photo').detail.url).toBe(PHOTO('markets/m1/a.jpg'));
  expect(item('bot_request')).toMatchObject({ can_approve: false, can_deny: true });
  expect(item('legacy_claim')).toMatchObject({ can_approve: true, can_deny: false });
  expect(item('vendor_profile').vendor).toMatchObject({ name: 'Bee Farm', email: 'seller@example.test' });
  expect(item('vendor_profile').detail).toMatchObject({ name: 'Bee Farm', categories: ['honey'], description: 'Bees', photo_urls: [PHOTO('vendors/v/a.jpg')] });
  expect((item('vendor_profile').detail.markets as { slug: string }[])[0].slug).toBe('hill-market');
  expect(item('vendor_application').detail).toMatchObject({ days: ['saturday'], message: 'Hello' });
  expect(item('vendor_document').detail).toMatchObject({ label: 'Insurance', content_type: 'application/pdf', expired: false });
});

test('operator: approving a claim publishes their edit and photo, with one email, a notification and an audit row', async () => {
  const userId = await addUser('operator');
  await addClaim(userId);
  await addChange(userId);
  const photo = await addPhoto(userId);
  const item = await waiting('claim');

  const { status, body } = await decide({ kind: 'claim', id: item.id, approve: true, note: 'Email matches the site' });
  expect(status).toBe(200);
  expect(body.item).toMatchObject({ kind: 'claim', id: item.id, status: 'approved', decided_by: 'ops-bot', note: 'Email matches the site' });
  expect(await db.select().from(schema.marketManagers)).toMatchObject([{ userId, marketId: 'm1', approvedBy: 'ops-bot' }]);
  expect(await db.select().from(schema.marketOverrides)).toMatchObject([{ marketId: 'm1', updatedBy: 'ops-bot', data: { about: { description: 'New words' } } }]);
  expect((await db.select().from(schema.marketPhotos).where(eq(schema.marketPhotos.id, photo.id)))[0].status).toBe('approved');
  expect(sent.map((email) => email.to)).toEqual(['operator@example.test']);
  expect((await bell(userId)).map((row) => row.kind)).toEqual(['claim_decided']);
  const rows = await audit();
  expect(rows).toMatchObject([{ id: body.audit_id, actor: 'ops-bot', marketId: 'm1', note: 'Email matches the site', status: 'applied' }]);
  expect(rows[0].details).toMatchObject({ kind: 'claim', approve: true, status: 'approved' });

  // Deciding it again, either way, changes nothing and tells nobody.
  for (const approve of [true, false]) {
    const again = await decide({ kind: 'claim', id: item.id, approve });
    expect(again.status).toBe(409);
    expect(again.body.item.status).toBe('approved');
  }
  expect(sent.length).toBe(1);
  expect((await audit()).length).toBe(1);
  expect((await queue()).total).toBe(0);
});

test('operator: denying a change, a photo and a claim', async () => {
  const userId = await addUser('operator');
  await addChange(userId);
  const change = await decide({ kind: 'change', id: (await waiting('change')).id, approve: false, note: 'No source' });
  expect(change).toMatchObject({ status: 200, body: { item: { status: 'rejected', decided_by: 'ops-bot', note: 'No source' } } });
  expect(sent).toMatchObject([{ to: 'operator@example.test' }]);
  expect(sent[0].text).toContain('No source');
  expect((await bell(userId)).map((row) => row.kind)).toEqual(['listing_decided']);

  const photo = await addPhoto(userId);
  expect(await decide({ kind: 'photo', id: photo.id, approve: false })).toMatchObject({ status: 200, body: { item: { status: 'rejected' } } });
  expect(deletedBlobs).toEqual([photo.blobUrl]);
  expect((await decide({ kind: 'photo', id: photo.id, approve: false })).status).toBe(409);

  await addClaim(userId);
  expect(await decide({ kind: 'claim', id: (await waiting('claim')).id, approve: false })).toMatchObject({ status: 200, body: { item: { status: 'rejected' } } });
  expect(await db.select().from(schema.marketManagers)).toEqual([]);
  expect(await db.select().from(schema.marketOverrides)).toEqual([]);
});

test('operator: a change and a photo can be approved on their own', async () => {
  const userId = await addUser('operator');
  await addChange(userId);
  await addPhoto(userId);
  expect(await decide({ kind: 'change', id: (await waiting('change')).id, approve: true })).toMatchObject({ status: 200, body: { item: { status: 'approved' } } });
  expect(await decide({ kind: 'photo', id: (await waiting('photo')).id, approve: true })).toMatchObject({ status: 200, body: { item: { status: 'approved', decided_by: 'ops-bot' } } });
});

test('operator: work from an unconfirmed claimant waits for the claim, and a claim that grew is refused', async () => {
  const userId = await addUser('operator');
  await addClaim(userId);
  const before = await waiting('claim');
  const change = await addChange(userId);
  const photo = await addPhoto(userId);
  expect((await decide({ kind: 'change', id: change.id, approve: true })).status).toBe(409);
  expect((await decide({ kind: 'photo', id: photo.id, approve: true })).status).toBe(409);
  const stale = await decide({ kind: 'claim', id: before.id, approve: true });
  expect(stale.status).toBe(409);
  expect(stale.body.item.status).toBe('pending');
  expect(await db.select().from(schema.marketOverrides)).toEqual([]);
  expect(sent).toEqual([]);
  expect((await decide({ kind: 'claim', id: (await waiting('claim')).id, approve: true })).status).toBe(200);
});

test('bot requests: photos can come down, but no listing can be removed, closed or merged', async () => {
  const status = { value: 'permanently_closed' };
  for (const [action, details] of [['remove_listing', {}], ['close_listing', { changes: { status } }], ['merge_redirect', {}]] as const) {
    const row = await addBotRequest(action, details);
    const refused = await decide({ kind: 'bot_request', id: row.id, approve: true });
    expect(refused.status).toBe(403);
    expect(refused.body.item.status).toBe('pending');
    expect(await decide({ kind: 'bot_request', id: row.id, approve: false })).toMatchObject({ status: 200, body: { item: { status: 'dismissed', decided_by: 'ops-bot' } } });
    expect((await decide({ kind: 'bot_request', id: row.id, approve: false })).status).toBe(409);
  }
  expect(await db.select().from(schema.marketOverrides)).toEqual([]);

  const userId = await addUser('operator');
  const photo = await addPhoto(userId);
  await db.update(schema.marketPhotos).set({ status: 'approved' });
  await addBotRequest('remove_photos', { photo_ids: [photo.id], other_urls: [] });
  const item = await waiting('bot_request');
  expect(item.detail.photos).toEqual([{ id: photo.id, url: photo.blobUrl }]);
  expect(await decide({ kind: 'bot_request', id: item.id, approve: true })).toMatchObject({ status: 200, body: { item: { status: 'approved' } } });
  expect((await db.select().from(schema.marketPhotos))[0].status).toBe('removed');
  // The bot's own log rows are not requests.
  expect((await decide({ kind: 'bot_request', id: (await audit())[0].id, approve: true })).status).toBe(404);
});

test('an older contact-form claim is marked handled once', async () => {
  const row = await addLegacyClaim();
  expect(await decide({ kind: 'legacy_claim', id: row.id, approve: true })).toMatchObject({ status: 200, body: { item: { status: 'reviewed', decided_by: 'ops-bot' } } });
  expect((await decide({ kind: 'legacy_claim', id: row.id, approve: true })).status).toBe(409);
  expect(await audit()).toMatchObject([{ marketId: '', actor: 'ops-bot' }]);
});

test('vendor: approving a profile publishes the version that was read', async () => {
  const userId = await addUser('seller');
  const vendor = await addVendor(userId, 'pending');
  const old = await waiting('vendor_profile');
  await db.update(schema.vendors).set({ proposed: profile('Wasp Farm'), submittedAt: new Date('2026-12-02T10:00:00Z') });
  expect((await decide({ kind: 'vendor_profile', id: old.id, approve: true })).status).toBe(409);
  expect((await decide({ kind: 'vendor_profile', id: vendor.id, approve: true })).status).toBe(409);
  expect((await db.select().from(schema.vendors))[0].profile).toBeNull();

  const item = await waiting('vendor_profile');
  expect(await decide({ kind: 'vendor_profile', id: item.id, approve: true })).toMatchObject({ status: 200, body: { item: { status: 'approved', decided_by: 'ops-bot' } } });
  expect((await db.select().from(schema.vendors))[0]).toMatchObject({ name: 'Wasp Farm', slug: 'wasp-farm', reviewedBy: 'ops-bot' });
  expect(sent.map((email) => email.to)).toEqual(['seller@example.test']);
  expect((await bell(userId)).map((row) => row.kind)).toEqual(['profile_decided']);
  expect(await audit()).toMatchObject([{ actor: 'ops-bot', marketId: '' }]);
  expect((await decide({ kind: 'vendor_profile', id: item.id, approve: false })).status).toBe(409);
});

test('vendor: denying a profile', async () => {
  await addVendor(await addUser('seller'), 'pending');
  const item = await waiting('vendor_profile');
  expect(await decide({ kind: 'vendor_profile', id: item.id, approve: false, note: 'Blurry photos' })).toMatchObject({ status: 200, body: { item: { status: 'rejected', note: 'Blurry photos' } } });
  expect(sent[0].text).toContain('Blurry photos');
});

test('vendor: applications, approved and denied, and not the ones an organizer decides', async () => {
  const userId = await addUser('seller');
  const vendor = await addVendor(userId, 'approved');
  const first = await addApplication(vendor.id, 'm1');
  const second = await addApplication(vendor.id, 'm2');
  expect(await decide({ kind: 'vendor_application', id: first.id, approve: true })).toMatchObject({ status: 200, body: { item: { status: 'approved', decided_by: 'ops-bot' } } });
  // Approved by us, not by the market, so no public "confirmed by the market" badge.
  expect((await db.select().from(schema.vendorApplications).where(eq(schema.vendorApplications.id, first.id)))[0].decidedRole).toBe('admin');
  // A second call would take the vendor off the market, which stays with an admin.
  expect((await decide({ kind: 'vendor_application', id: first.id, approve: false })).status).toBe(409);
  expect(sent.length).toBe(1);

  const organizer = await addUser('organizer');
  await db.insert(schema.marketManagers).values({ userId: organizer, marketId: 'm2' });
  expect((await queue()).counts.vendor_application).toBe(0);
  const restricted = await decide({ kind: 'vendor_application', id: second.id, approve: true });
  expect(restricted.status).toBe(403);
  expect(restricted.body.item).toBeUndefined();
  await db.delete(schema.marketManagers);
  expect(await decide({ kind: 'vendor_application', id: second.id, approve: false, note: 'Full' })).toMatchObject({ status: 200, body: { item: { status: 'denied', note: 'Full' } } });
});

test('vendor: documents, approved, denied, and swapped for another file', async () => {
  const vendor = await addVendor(await addUser('seller'), 'approved');
  const first = await addApplication(vendor.id, 'm1');
  const second = await addApplication(vendor.id, 'm2');
  const submission = await addDocument(vendor.id, first.id);
  const old = await waiting('vendor_document');
  const [other] = await db.insert(schema.vendorDocuments).values({ vendorId: vendor.id, label: 'Other', pathname: 'docs/other', contentType: 'image/png', size: 5 }).returning();
  await db.update(schema.vendorDocumentSubmissions).set({ documentId: other.id }).where(eq(schema.vendorDocumentSubmissions.id, submission.id));
  expect((await decide({ kind: 'vendor_document', id: old.id, approve: true })).status).toBe(409);
  const item = await waiting('vendor_document');
  expect(await decide({ kind: 'vendor_document', id: item.id, approve: true })).toMatchObject({ status: 200, body: { item: { status: 'approved', decided_by: 'ops-bot' } } });
  expect((await decide({ kind: 'vendor_document', id: item.id, approve: false, note: 'No' })).status).toBe(409);

  await addDocument(vendor.id, second.id);
  expect(await decide({ kind: 'vendor_document', id: (await waiting('vendor_document')).id, approve: false, note: 'Expired' })).toMatchObject({ status: 200, body: { item: { status: 'rejected' } } });
  expect(sent.at(-1)!.text).toContain('Expired');
});

test('only the ops bot itself is let past the admin check, not an account that shares its id', async () => {
  const { decideReviewItem } = await import('@/lib/reviewDecisions');
  const { OPS_BOT, isAdmin } = await import('@/lib/organizer');
  const vendor = await addVendor(await addUser('seller'), 'approved');
  const application = await addApplication(vendor.id);
  const decision = { kind: 'vendor_application', id: application.id, vendorId: vendor.id, approve: true } as const;
  expect((await decideReviewItem({ ...OPS_BOT }, decision)).ok).toBe(false);
  expect(isAdmin(OPS_BOT)).toBe(false);
  // An admin's decision takes the same path and is not logged as the bot's.
  const admin = { id: 'admin', name: 'Admin', email: 'admin@example.test', emailVerified: true };
  expect((await decideReviewItem(admin, decision)).ok).toBe(true);
  expect((await db.select().from(schema.vendorApplications))[0].decidedBy).toBe('admin');
  expect(await audit()).toEqual([]);
});

test('data refresh: dates, the last error and each source, from the committed files', async () => {
  const response = await refreshRoute.GET(new Request('http://localhost/api/bot/data-refresh', { headers: auth }));
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  const { official, usda } = await response.json();
  expect(Date.parse(official.last_success_at)).toBeGreaterThan(0);
  expect(Date.parse(official.last_attempt_at)).toBeGreaterThan(0);
  expect(official.failing).toBe(official.failures_since_success > 0);
  expect(official.sources.length).toBeGreaterThan(0);
  for (const source of official.sources) expect(typeof source.listing_count).toBe('number');
  expect(usda.listing_count).toBeGreaterThan(0);
});
