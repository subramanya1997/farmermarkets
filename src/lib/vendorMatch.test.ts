import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { FarmerMarket } from './api';
import { matchForVendor } from './vendorMatch.ts';
import { visiblePin } from './vendorDiscovery.ts';
import { OPEN_CATEGORIES, type SeasonCategories } from './seasonRules.ts';

const listing: FarmerMarket = {
  id: 'a', slug: 'orchard', name: 'Orchard', products: ['Carrots'], has_fresh_produce: true,
  location: { lat: 37.3, lon: -121.8 },
};
const limited: SeasonCategories = { limited: true, allowed: ['fresh_produce', 'eggs'], caps: { fresh_produce: 1 } };

test('a product name match, an explicit season category and a directory clue have distinct reasons', () => {
  assert.equal(matchForVendor(listing, limited, {}, ['fresh_produce'], [' CARROTS ']).match, 'Market lists carrots');
  assert.equal(matchForVendor(listing, limited, {}, ['eggs'], []).match, 'Accepts eggs');
  assert.equal(matchForVendor(listing, OPEN_CATEGORIES, {}, ['fresh_produce'], []).match, 'Market lists fruits and vegetables');
  assert.deepEqual(matchForVendor(listing, OPEN_CATEGORIES, {}, ['honey'], []), {});
  assert.deepEqual(matchForVendor(listing, limited, {}, [], []), {});
});

test('published restrictions and capacity override directory clues without hiding other eligible categories', () => {
  const full = { fresh_produce: 1 };
  assert.equal(matchForVendor(listing, limited, full, ['fresh_produce'], ['Carrots']).match, undefined);
  assert.match(matchForVendor(listing, limited, full, ['fresh_produce'], []).categoryNote!, /full/);
  assert.equal(matchForVendor(listing, limited, full, ['fresh_produce', 'eggs'], ['Carrots']).match, 'Accepts eggs');
  assert.equal(matchForVendor(listing, { ...limited, allowed: ['eggs'] }, {}, ['fresh_produce'], ['Carrots']).match, undefined);
});

test('a suppressed pin never leaves the server, even for a typed search', () => {
  assert.equal(visiblePin({ ...listing, suppress_map: true }), undefined);
  assert.equal(visiblePin({ location: { lat: 0, lon: 0 } }), undefined);
  assert.equal(visiblePin({ location: { lat: -91, lon: 40 } }), undefined);
  assert.deepEqual(visiblePin(listing), listing.location);
});
