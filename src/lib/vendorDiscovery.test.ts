import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { FarmerMarket } from './api';
import type { SeasonView } from './seasonsData';
import { approximate, discoveryCandidates, intakeStatus, publishedFees } from './vendorDiscovery.ts';
import { emptyOffer } from './seasonOffer.ts';

const origin = { lat: 37.33, lon: -121.89 };
function listing(slug: string, lat: number, extras = {}): FarmerMarket {
  return { id: slug, slug, name: slug, location: { lat, lon: origin.lon }, ...extras } as FarmerMarket;
}
const listings = [
  listing('far', 43.1, { city: 'Out of town', zip_code: '97401' }),
  listing('near', 37.45), listing('nearest', 37.34),
  listing('hidden', 37.33, { suppress_map: true }),
  listing('no-pin', 0, { location: undefined }),
  listing('closed', 37.33, { first_party: { operations: { status: { value: { value: 'temporarily_closed' } } } } }),
];

test('proximity is approximate, distance ordered, bounded, and excludes suppressed pins and closures', () => {
  assert.deepEqual(approximate({ lat: 37.334, lon: -121.8897 }), origin);
  assert.deepEqual(discoveryCandidates(listings, '', origin).map(m => m.market.slug), ['nearest', 'near']);
  assert.deepEqual(discoveryCandidates(listings, '', null), []);
});

test('search works without location, outside the radius and never reveals hidden distances', () => {
  assert.equal(discoveryCandidates(listings, '97401', null)[0].market.slug, 'far');
  assert.equal(discoveryCandidates(listings, 'out of town', origin)[0].market.slug, 'far');
  assert.equal(discoveryCandidates(listings, 'hidden', origin)[0].miles, null);
  assert.deepEqual(discoveryCandidates(listings, '!!', origin), []);
});

const today = '2027-04-10';
const offer = { ...emptyOffer(), dates: ['2027-04-03', today] };
const live = { window: 'open', paused: false, privateDraft: false, offer } as SeasonView;
test('discovery only advertises accepting, managed markets with an open season', () => {
  assert.equal(intakeStatus(false, true, live, today), 'directory');
  assert.equal(intakeStatus(true, false, live, today), 'paused');
  assert.equal(intakeStatus(true, true, { ...live, paused: true }, today), 'paused');
  assert.equal(intakeStatus(true, true, { ...live, privateDraft: true }, today), 'closed');
  assert.equal(intakeStatus(true, true, { ...live, window: 'not_yet' }, today), 'soon');
  assert.equal(intakeStatus(true, true, { ...live, window: 'closed' }, today), 'closed');
  assert.equal(intakeStatus(true, true, live, today), 'open');
  assert.equal(intakeStatus(true, true, { ...live, offer: null }, today), 'open');
  assert.equal(intakeStatus(true, true, live, '2027-04-11'), 'closed');
  const sold = { ...offer.types[0], soldOut: [today] };
  assert.equal(intakeStatus(true, true, { ...live, offer: { ...offer, types: [sold] } }, today), 'full');
  assert.equal(intakeStatus(true, true, { ...live, offer: { ...offer, types: [sold, ...offer.types] } }, today), 'open');
});

test('prices retain cents and do not combine separate plans or types', () => {
  const rate = { ...offer.types[0], dailyCents: 3550, reviewCents: 1000 };
  assert.equal(publishedFees({ ...offer, types: [rate] }), '$35.50 per stall per day · $10 review');
  assert.equal(publishedFees({ ...offer, types: [rate, ...offer.types] }), 'Fees vary by vendor type');
  assert.equal(publishedFees(null), undefined);
});
