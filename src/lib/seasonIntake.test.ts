import test from 'node:test';
import assert from 'node:assert/strict';
import { draftSchema, offerSchema, prepareSubmission, publishProblem } from './seasonIntake.ts';
import { approvedSeasonDates, emptyOffer, marketDay, quoteSeason, type SeasonRequest } from './seasonOffer.ts';

const dates = ['2027-01-10', '2027-01-17'];
const offer = {
  ...emptyOffer(), timezone: 'America/Los_Angeles', agreement: 'Pilot terms', dates, membershipCents: 13500,
  types: [{ name: 'Truck', dailyCents: 11500, reviewCents: 1500, soldOut: [] }],
  plans: [{ name: 'Monthly', discountCents: 500 }],
};
const request: SeasonRequest = {
  revision: 2, type: 'Truck', dates, products: ['Tacos', 'Horchata'], lead: 'Jose', phone: '+1 555 555 5555',
  stall: offer.stalls[0], quantity: 1, preference: 'Corner', plan: 'Monthly', agreed: true, signature: 'Owner',
};
const season = { startsOn: dates[0], endsOn: dates[1], applicationsOpenOn: null, applicationsCloseOn: null };
const submit = (patch: Partial<SeasonRequest> = {}, changes: Partial<typeof offer> = {}) =>
  prepareSubmission({ ...request, ...patch }, { ...offer, ...changes }, 2, 'owner', [], {}, new Date('2027-01-09T15:00Z'));

test('draft accepts unfinished text but publishing checks every group and calendar day', () => {
  assert.ok(offerSchema.safeParse(emptyOffer()).success);
  assert.equal(publishProblem(offer, season), null);
  for (const change of [{ agreement: '' }, { dates: [] }, { dates: [dates[0], dates[0]] },
    { dates: ['2027-01-18'] }, { plans: [] }, { handbook: 'javascript:example' }, { stalls: ['Tent', 'tent'] },
    { types: [{ ...offer.types[0], soldOut: ['2027-01-01'] }] }]) {
    assert.ok(publishProblem({ ...offer, ...change }, season));
  }
  for (const change of [{ membershipCents: -1 }, { membershipCents: 0.5 }, { timezone: 'Unknown' }, { dates: ['2027-02-29'] }]) {
    assert.equal(offerSchema.safeParse({ ...offer, ...change }).success, false);
  }
});

test('quote is computed in cents once per application, with one saving per day', () => {
  assert.equal(quoteSeason(offer, request)?.totalCents, 37000);
  assert.equal(quoteSeason(offer, { ...request, dates: [dates[0]] })?.totalCents, 26000);
  assert.equal(quoteSeason(offer, { ...request, quantity: 2 })?.totalCents, 60000);
  assert.equal(quoteSeason(offer, { ...request, plan: 'Other' }), null);
  assert.equal(quoteSeason({ ...offer, plans: [{ name: 'Monthly', discountCents: 50000 }] }, request)?.totalCents, 15000);
});

test('a saved draft may be incomplete, a signed submission may not', () => {
  assert.ok(draftSchema.safeParse({ request: { ...request, agreed: false, dates: [] }, category: '', message: '', stallNote: '', answers: {} }).success);
  for (const patch of [{ agreed: false }, { signature: ' ' }, { revision: 1 }, { phone: '' }, { lead: '' }, { dates: [] },
    { dates: [dates[0], dates[0]] }, { products: ['A', 'a'] }, { dates: ['2027-01-11'] }, { stall: 'other' },
    { type: 'unknown' }, { plan: '' }, { quantity: 0 }, { quantity: 11 }]) assert.equal(submit(patch).ok, false);
  assert.equal(prepareSubmission(request, { ...offer, types: [{ ...offer.types[0], soldOut: [dates[1]] }] },
    2, 'owner', [], {}, new Date('2027-01-01T10:00Z')).ok, false);
});

test('a signed snapshot never implies automatic approval or a legacy schedule', () => {
  const sent = submit();
  assert.ok(sent.ok);
  assert.equal(approvedSeasonDates(null), null);
  assert.deepEqual(approvedSeasonDates(sent.decisions), []);
  const automatic = submit({}, { autoDates: true });
  assert.ok(automatic.ok);
  assert.deepEqual(approvedSeasonDates(automatic.decisions), dates);
  assert.equal(automatic.decisions.products.Tacos, 'pending');
  assert.equal(automatic.submission.quote.totalCents, 37000);
});

test('market-local dates include the last day and respect daylight saving', () => {
  assert.equal(marketDay('America/Los_Angeles', new Date('2027-01-11T07:59Z')), '2027-01-10');
  assert.equal(marketDay('America/Los_Angeles', new Date('2027-06-11T07:00Z')), '2027-06-11');
  assert.equal(prepareSubmission(request, offer, 2, 'owner', [], {}, new Date('2027-01-11T08:00Z')).ok, false);
});

test('season forecast counts one membership, approved spaces only, and highlights pending work', async () => {
  const { planSeason } = await import('./seasonPlanning.ts');
  const sent = submit();
  assert.ok(sent.ok);
  sent.decisions.dates[dates[0]] = 'approved';
  const vendor = { id: 'a', vendor: { name: 'Truck' }, status: 'approved', progress: { missingRequired: 0, rejected: 0 },
    seasonLines: sent.decisions, booking: { quote: sent.submission.quote, quantity: 1 } };
  const plan = planSeason([vendor], dates, dates[0]);
  assert.equal(plan.next?.spaces, 1);
  assert.equal(plan.schedule[1].requested, 1);
  assert.equal(plan.review + plan.membership + plan.booths, 26000);
  assert.match(plan.tasks[0].reason, /1 date pending/);
  const waiting = planSeason([{ ...vendor, status: 'pending' }], dates, dates[0]);
  assert.equal(waiting.next?.spaces, 0);
  assert.equal(waiting.membership + waiting.booths, 0);
  assert.equal(waiting.review, 1500);
});

test('the market pin determines the local date, including locations in a split state', async () => {
  const { marketTimezone, marketToday } = await import('./marketClock.ts');
  const moment = new Date('2027-06-02T04:15:00.000Z');
  const sanJose = { location: { lat: 37.3382, lon: -121.8863 } };
  expectDay(sanJose, 'America/Los_Angeles', '2027-06-01');
  expectDay({ location: { lat: 30.4, lon: -87.2 }, state: 'FL' }, 'America/Chicago', '2027-06-01');
  expectDay({ location: { lat: 25.75, lon: -80.2 }, state: 'FL' }, 'America/New_York', '2027-06-02');
  function expectDay(market: Parameters<typeof marketTimezone>[0], zone: string, day: string) {
    assert.equal(marketTimezone(market), zone);
    assert.deepEqual(marketToday(market, moment), { from: day, to: day });
  }
  assert.equal(marketTimezone({ state: 'California' }), 'America/Los_Angeles');
  assert.equal(marketTimezone({ ...sanJose, first_party: { operations: { timezone: { value: 'invalid' } } } }), 'America/Los_Angeles');
  assert.equal(marketTimezone({ state: 'FL' }), undefined);
  assert.equal(marketTimezone({ location: { lat: NaN, lon: 181 } }), undefined);
  assert.equal(marketTimezone({}), undefined);
  assert.match(publishProblem({ ...offer, timezone: '' }, season)!, /location/);
});
