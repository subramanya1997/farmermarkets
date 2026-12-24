/** Offline, isolated Bun process. Exercise the real migrations and service functions. */
import { test, mock, expect } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { drizzle } from 'drizzle-orm/pglite';
import { eq } from 'drizzle-orm';
import * as schema from '../src/db/schema.ts';
import { emptyOffer } from '../src/lib/seasonOffer.ts';

const pg = new PGlite({ extensions: { pg_trgm } });
const db = drizzle(pg, { schema });
// Neon executes batches in one transaction. Exercise the same SQL with PGlite.
db.batch = statements => db.transaction(async tx => {
  for (const statement of statements) await tx.execute(statement.getSQL());
});
const market = { id: 'test', slug: 'test-market', name: 'Test Market', location: { lat: 37.3382, lon: -121.8863 } };
const person = id => ({ id, name: id, email: id + '@example.test', emailVerified: true });
const manager = person('manager');
const applicant = person('applicant');
const stranger = person('other');
const platform = person('platform');
const helper = person('helper');
const isPlatform = user => user.id === platform.id;
let preview = null;
mock.module('server-only', () => ({}));
mock.module('next/cache', () => ({ revalidatePath() {}, revalidateTag() {} }));
mock.module('../src/db/index.ts', () => ({ getDb: () => db, dbSchema: schema }));
mock.module('../src/lib/organizer.ts', () => ({
  organizerPreviewMarket: async () => preview,
  canManageMarket: async (user, id) => isPlatform(user) || (user.id === manager.id && id === market.id), canReview: isPlatform,
  getMarketsByIds: async ids => ids.includes(market.id) ? [market] : [],
  getPublishedMarket: async () => market, isAdmin: isPlatform, managedMarketIds: async () => [market.id],
  managersFor: async () => [], revalidateMarket: async () => {},
}));
mock.module('../src/lib/organizerEmails.ts', () => ({ adminEmails: () => [platform.email], escapeHtml: s => s, sendOrganizerEmail: async () => true }));
mock.module('../src/lib/notify.ts', () => ({ notify: async () => {}, notifyMarketTeam: async () => {} }));
mock.module('../src/lib/posthogServer.ts', () => ({ getPostHogServer: () => null }));

test('private season → publish → save/resume → sign → review → republish, using isolated Postgres', async () => {
  try {
    for (const sql of readdirSync('drizzle').filter(f => f.endsWith('.sql')).sort()) {
      await pg.exec(readFileSync('drizzle/' + sql, 'utf8'));
    }
    const seasons = await import('../src/lib/seasons.ts');
    const data = await import('../src/lib/seasonsData.ts');
    const vendors = await import('../src/lib/vendors.ts');
    const reviews = await import('../src/lib/seasonReview.ts');
    const compliance = await import('../src/lib/compliance.ts');
    const access = await import('../src/lib/applicationAccess.ts');
    await db.insert(schema.user).values([manager, applicant, stranger, platform, helper]);
    await db.insert(schema.marketManagers).values([
      { marketId: market.id, userId: manager.id, role: 'owner' },
      { marketId: market.id, userId: helper.id, role: 'helper' },
    ]);
    expect(await access.canReviewApplications(platform, 'unclaimed')).toBe(true);
    const profile = { name: 'Cooking Co', products: ['fresh_produce'], items: ['Chiles'], social_profiles: [], photos: [] };
    const [vendor] = await db.insert(schema.vendors).values({
      userId: applicant.id, slug: 'truck', name: profile.name, status: 'draft', proposed: profile, unsubscribeToken: 'test',
    }).returning();
    expect((await seasons.startNextSeason(platform, market)).ok).toBe(false);
    const next = await seasons.startNextSeason(manager, market);
    expect(next.ok).toBe(true);
    const id = next.seasonId;
    const all = await data.seasonsFor(market.id);
    expect(data.applySeason(all).id).toBe(all.current.id);
    expect((await seasons.makeSeasonCurrent(manager, market, id)).ok).toBe(false);
    await expect(vendors.applicationFormFor(applicant, market, id)).rejects.toThrow();
    expect((await vendors.submitApplication(applicant, market, { season_id: id, days: [] })).ok).toBe(false);
    const details = { name: 'Winter', starts_on: '2099-01-01', ends_on: '2099-03-01', applications_open_on: '', applications_close_on: '' };
    expect((await seasons.saveSeasonDetails(stranger, market, id, details, 0)).ok).toBe(false);
    expect((await seasons.saveSeasonDetails(manager, market, id, details, 0)).ok).toBe(true);
    expect((await seasons.saveSeasonQuestions(manager, market, id, [], 1)).ok).toBe(true);
    const dates = ['2099-01-04', '2099-01-11'];
    const offer = { ...emptyOffer(), timezone: 'Asia/Tokyo', dates, agreement: 'Original terms', membershipCents: 13500 };
    expect((await seasons.saveOffer(manager, market, id, 1, 'publish', offer)).ok).toBe(false);
    expect((await seasons.saveOffer(platform, market, id, 2, 'publish', offer)).ok).toBe(false);
    expect((await seasons.saveOffer(manager, market, id, 2, 'publish', offer)).ok).toBe(true);
    expect(data.applySeason(await data.seasonsFor(market.id)).id).toBe(id);
    const started = await vendors.startVendor(applicant, {
      name: profile.name, products: profile.products, applicationMarket: market.slug, markets: [],
    });
    expect(started.ok).toBe(true);
    expect(await vendors.getVendorForUser(applicant.id)).toMatchObject({ profile: null, marketOnly: true });
    expect(await vendors.nextPendingApplicationId(market.id)).toBeNull();
    expect((await vendors.submitApplication(applicant, market, { days: [] }, { lenient: true })).ok).toBe(false);
    const request = {
      revision: 1, dates, products: ['Chiles', 'Basil'], lead: 'Jo', phone: '408 555 7890',
      stall: offer.stalls[0], quantity: 1, preference: 'Private', type: 'Vendor', plan: 'Standard',
      signature: 'Owner', agreed: true,
    };
    const draft = { request, category: '', message: '', stallNote: '', answers: {} };
    expect((await vendors.saveApplicationDraft(applicant, market, id, draft)).ok).toBe(true);
    expect((await vendors.getApplicationDrafts(stranger)).length).toBe(0);
    const form = await vendors.applicationFormFor(applicant, market, id);
    expect(form.draft.request.signature).toBe('');
    expect(form.catalog).toContain('Chiles');
    expect(form.offer.timezone).toBe('America/Los_Angeles');
    const input = { days: [], season_id: id, request };
    expect((await seasons.saveOffer(manager, market, id, 3, 'pause', offer)).ok).toBe(true);
    expect((await vendors.submitApplication(applicant, market, input)).ok).toBe(false);
    expect((await seasons.saveOffer(manager, market, id, 4, 'resume', offer)).ok).toBe(true);
    const sent = await vendors.submitApplication(applicant, market, input);
    expect(sent.ok).toBe(true);
    expect((await vendors.submitApplication(applicant, market, input)).applicationId).toBe(sent.applicationId);
    expect(await vendors.getApplicationDrafts(applicant)).toEqual([]);
    const queue = (await vendors.pendingApplicationsByMarket([market.id])).get(market.id);
    expect(queue.n).toBe(1);
    expect(queue.applications[0]).toMatchObject({ id: sent.applicationId, name: profile.name, season: 'Winter' });
    expect(await vendors.nextPendingApplicationId(market.id)).toBe(sent.applicationId);
    const review = await reviews.seasonReviewFor(manager, market.id, sent.applicationId);
    expect(await reviews.seasonReviewFor(stranger, market.id, sent.applicationId)).toBeNull();
    expect(review.submission.request.preference).toBe('Private');
    expect(review.decisions.dates[dates[0]]).toBe('pending');
    const change = { version: 0, submittedAt: review.submission.submittedAt, dates: [[dates[0], 'approved']], products: [['Basil', 'declined']], note: '' };
    // A submitted business is frozen and reviewable before any public listing.
    await db.update(schema.vendors).set({ proposed: { ...profile, name: 'Later draft' } }).where(eq(schema.vendors.id, vendor.id));
    expect((await vendors.pendingApplicationsByMarket([market.id])).get(market.id).applications[0].name).toBe(profile.name);
    const desk = await vendors.marketVendorDesk(manager, market, id);
    expect(desk.applications[0].vendor).toMatchObject({ name: profile.name, live: false, canApprove: true });
    expect((await compliance.complianceBoard(manager, market)).vendors[0].name).toEqual(profile.name);
    const [file] = await db.insert(schema.vendorDocuments).values({
      label: 'Permit', vendorId: vendor.id, pathname: '/current', contentType: 'image/png', size: 330,
    }).returning();
    const [attachment] = await db.insert(schema.vendorDocumentSubmissions).values({
      applicationId: sent.applicationId, requirementKey: 'permit', documentId: file.id,
    }).returning();
    const [earlier] = await db.insert(schema.vendorDocumentVersions).values({
      documentId: file.id, pathname: '/old', contentType: 'image/png', size: 220, uploadedAt: new Date(),
    }).returning();
    expect((await vendors.documentForDownload(manager, file.id)).pathname).toBe('/current');
    expect((await compliance.versionForDownload(applicant, file.id, earlier.id)).pathname).toBe('/old');
    expect(await compliance.versionForDownload(manager, file.id, earlier.id)).toBeNull();
    for (const user of [helper, platform]) {
      expect(await vendors.marketVendorDesk(user, market, id)).toBeNull();
      expect(await vendors.deskApplication(user, market, sent.applicationId)).toBeNull();
      expect((await vendors.decideApplication(user, sent.applicationId, true)).ok).toBe(false);
      expect(await reviews.seasonReviewFor(user, market.id, sent.applicationId)).toBeNull();
      expect((await reviews.saveSeasonReview(user, market, sent.applicationId, change)).ok).toBe(false);
      expect((await seasons.waitlistApplication(user, market, sent.applicationId)).ok).toBe(false);
      expect((await seasons.waitlistApplicationAsAdmin(user, sent.applicationId)).ok).toBe(false);
      expect(await compliance.complianceBoard(user, market)).toBeNull();
      expect((await compliance.askForDocuments(user, market, sent.applicationId)).ok).toBe(false);
      expect((await vendors.decideDocument(user, attachment.id, true)).ok).toBe(false);
      expect(await vendors.documentForDownload(user, file.id)).toBeNull();
      expect(await compliance.versionForDownload(user, file.id, earlier.id)).toBeNull();
    }
    // Preview can review the submitted copy, including its attachments, without
    // changing who receives the application or disclosing prior document versions.
    preview = market;
    expect(await reviews.seasonReviewFor(platform, market.id, sent.applicationId)).not.toBeNull();
    expect((await vendors.documentForDownload(platform, file.id)).pathname).toBe('/current');
    expect(await compliance.versionForDownload(platform, file.id, earlier.id)).toBeNull();
    expect(await vendors.documentForDownload(helper, file.id)).toBeNull();
    preview = null;
    expect(await vendors.documentForDownload(platform, file.id)).toBeNull();
    // Losing the last reviewer must not route private applications to platform staff.
    await db.delete(schema.marketManagers).where(eq(schema.marketManagers.userId, manager.id));
    expect(await vendors.marketVendorDesk(platform, market, id)).toBeNull();
    expect(await compliance.complianceBoard(platform, market)).toBeNull();
    expect(await vendors.documentForDownload(platform, file.id)).toBeNull();
    await db.insert(schema.marketManagers).values({ marketId: market.id, userId: manager.id, role: 'owner' });
    expect((await reviews.saveSeasonReview(manager, market, sent.applicationId, change)).ok).toBe(true);
    expect((await reviews.saveSeasonReview(manager, market, sent.applicationId, change)).ok).toBe(false);
    expect((await vendors.decideApplication(manager, sent.applicationId, true, '', market.id)).ok).toBe(true);
    expect(await vendors.nextPendingApplicationId(market.id)).toBeNull();
    const edited = { ...offer, agreement: 'New terms' };
    expect((await seasons.saveOffer(manager, market, id, 5, 'save', edited)).ok).toBe(true);
    expect((await data.seasonsFor(market.id)).upcoming.offer.agreement).toBe(offer.agreement);
    expect((await seasons.saveOffer(manager, market, id, 6, 'publish', edited)).ok).toBe(true);
    const receipt = await vendors.applicationFormFor(applicant, market, id);
    expect(receipt.submission.offer.agreement).toBe(offer.agreement);
    expect(receipt.decisions.dates).toEqual({ [dates[0]]: 'approved', [dates[1]]: 'pending' });
    expect(await db.select().from(schema.seasonApplicationHistory)).toHaveLength(3);
    expect(await db.select().from(schema.seasonFormHistory)).toHaveLength(2);
    // A direct stale database write simulates publication after request validation.
    await expect(db.update(schema.vendorApplications).set({ submission: review.submission })
      .where(eq(schema.vendorApplications.vendorId, vendor.id)).execute()).rejects.toThrow();
    const stalls = await import('../src/lib/stalls.ts');
    const datesNow = dates.map(day => new Date(day + 'T18:00:00Z'));
    const records = dates.map(day => ({ day, marketId: market.id, vendorId: vendor.id, checkedAt: new Date(day + 'T16:00:00Z'), checkedBy: manager.id, checkIn: 'present', vendorNote: 'private' }));
    await db.insert(schema.marketAttendance).values(records);
    expect(await stalls.publicHereToday(market, datesNow[0])).toEqual([]);
    const switched = await seasons.makeSeasonCurrent(manager, market, id);
    expect(switched.ok).toBe(true);
    expect((await seasons.makeSeasonCurrent(manager, market, id)).ok).toBe(false);
    // Market approval alone does not publish a business, even after check-in.
    expect(await stalls.publicHereToday(market, datesNow[0])).toEqual([]);
    await db.update(schema.vendors).set({ profile, proposed: null, status: 'approved', marketOnly: false }).where(eq(schema.vendors.id, vendor.id));
    expect(await stalls.publicHereToday(market, datesNow[1])).toEqual([]);
    expect(await stalls.publicHereToday(market, datesNow[0])).toEqual([{slug:'truck',name:'Cooking Co'}]);
    await db.update(schema.vendors).set({suspendedAt:new Date()}).where(eq(schema.vendors.id,vendor.id));
    expect(await stalls.publicHereToday(market, datesNow[0])).toEqual([]);
    await db.update(schema.vendors).set({suspendedAt:null}).where(eq(schema.vendors.id,vendor.id));
    await db.update(schema.marketAttendance).set({checkIn:'absent'}).where(eq(schema.marketAttendance.vendorId, vendor.id));
    expect(await stalls.publicHereToday(market, datesNow[0])).toEqual([]);

    const sales = await import('../src/lib/marketSales.ts');
    const range = { from: dates[1], to: dates[1] };
    expect((await sales.saveSalesReport(applicant, market, { day: dates[1], total: '40' }, range)).ok).toBe(false);
    expect((await sales.saveSalesReport(applicant, market, { day: dates[0], total: '40' }, range)).ok).toBe(true);
    const again = await seasons.startNextSeason(manager, market);
    expect(again.ok).toBe(true);
    const editor = (await data.seasonEditor(market.id)).upcoming;
    expect(editor.editor.draft.membershipCents).toBe(13500);
    expect(editor.editor.draft.dates).toEqual([]);
    expect(editor.editor.draft.agreement).toBe('');
    const spring = { ...details, starts_on: '2027-03-14', ends_on: '2027-03-14',
      applications_open_on: '2027-03-14', applications_close_on: '2027-03-14' };
    expect((await seasons.saveSeasonDetails(manager, market, again.seasonId, spring, 0)).ok).toBe(true);
    expect((await seasons.saveOffer(manager, market, again.seasonId, 1, 'publish', { ...offer, dates: ['2027-03-14'] })).ok).toBe(true);
    const saved = (await data.seasonEditor(market.id)).upcoming.editor.published;
    expect(saved.opensAt).toBe('2027-03-14T08:00:00Z');
    expect(saved.closesAt).toBe('2027-03-15T07:00:00Z');
    // Each market gets its own capped preview, with an uncapped total.
    const applicants = Array.from({ length: 5 }, (_, i) => person('queue' + i));
    await db.insert(schema.user).values(applicants);
    const businesses = await db.insert(schema.vendors).values(applicants.map(({ id }, i) => ({
      userId: id, slug: id, name: id, status: 'approved', profile, unsubscribeToken: id,
      suspendedAt: i === 0 ? new Date() : null,
    }))).returning();
    await db.insert(schema.vendorApplications).values(businesses.flatMap(({ id }, i) =>
      ['queue-market', 'second-market'].map(marketId => ({
        vendorId: id, marketId, createdAt: new Date(Date.UTC(2026, 2, i + 1)),
      }))));
    const queues = await vendors.pendingApplicationsByMarket(['queue-market', 'second-market']);
    for (const key of ['queue-market', 'second-market']) {
      expect(queues.get(key).n).toBe(4);
      expect(queues.get(key).applications.map(row => row.name)).toEqual(['queue1', 'queue2', 'queue3']);
    }
    expect((await vendors.pendingApplicationsByMarket([])).size).toBe(0);
    // A suspended account between two eligible businesses cannot consume a move.
    const otherMarket = { ...market, id: 'waitlist', slug: 'waitlist' };
    await db.insert(schema.marketManagers).values({ userId: manager.id, marketId: otherMarket.id, role: 'manager' });
    const line = await data.ensureCurrentSeason(otherMarket.id, manager.id);
    const waiting = await db.insert(schema.vendorApplications).values([1, 0, 2].map((index, i) => ({
      vendorId: businesses[index].id, marketId: otherMarket.id, seasonId: line.id, status: 'waitlisted', waitlistPosition: i + 1,
    }))).returning();
    expect((await data.waitlistPlaces([line.id])).get(waiting[2].id)).toEqual({ place: 2, of: 2 });
    expect((await seasons.moveOnWaitlist(platform, otherMarket, waiting[2].id, 'up')).ok).toBe(false);
    expect((await seasons.moveOnWaitlist(manager, otherMarket, waiting[2].id, 'up')).ok).toBe(true);
    expect((await data.waitlistPlaces([line.id])).get(waiting[2].id)).toEqual({ place: 1, of: 2 });
  } finally {
    await pg.close();
  }
}, 30000);
