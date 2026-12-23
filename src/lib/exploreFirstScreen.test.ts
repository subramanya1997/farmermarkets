import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EXPLORER_PAGE_SIZE, countriesNearestFirst, firstScreen, roundCoordinate } from './exploreFirstScreen.ts';
import { recommendedOrder, withDistanceFrom } from './marketSearch.ts';
import type { FarmerMarket } from './api.ts';

const AUSTIN = { lat: 30.27, lon: -97.74 };

function market(id: string, lat?: number, lon?: number, overrides: Partial<FarmerMarket> = {}): FarmerMarket {
  return {
    id,
    slug: id,
    name: id,
    ...(lat === undefined || lon === undefined ? {} : { location: { lat, lon } }),
    ...overrides,
  } as FarmerMarket;
}

test('withDistanceFrom measures from the origin and puts the nearest first', () => {
  const ranked = withDistanceFrom(
    [market('dallas', 32.78, -96.8), market('austin', 30.25, -97.75), market('nowhere')],
    AUSTIN
  );
  assert.deepEqual(ranked.map((entry) => entry.id), ['austin', 'dallas', 'nowhere']);
  assert.ok((ranked[0].distance ?? Infinity) < 5);
  assert.ok((ranked[1].distance ?? 0) > 150 && (ranked[1].distance ?? 0) < 250);
  assert.equal(ranked[2].distance, Infinity);
});

test('withDistanceFrom leaves the list alone when there is no origin', () => {
  const records = [market('b', 1, 1), market('a', 2, 2)];
  const ranked = withDistanceFrom(records, null);
  assert.equal(ranked, records);
  assert.equal(ranked[0].distance, undefined);
});

test('recommendedOrder keeps dropped records last and does not reorder ties', () => {
  const ranked = recommendedOrder([
    market('dropped', undefined, undefined, { distance: 1, unverified: true }),
    market('first', undefined, undefined, { distance: 2, verified: true }),
    market('second', undefined, undefined, { distance: 2, verified: true }),
  ]);
  assert.deepEqual(ranked.map((entry) => entry.id), ['first', 'second', 'dropped']);
});

test('firstScreen sends one page, the total, and the count within reach', () => {
  const nearby = Array.from({ length: 40 }, (_, index) => market(`near-${index}`, 30.27 + index * 0.001, -97.74));
  const far = Array.from({ length: 10 }, (_, index) => market(`far-${index}`, 47.6 + index * 0.001, -122.33));
  const screen = firstScreen([...far, ...nearby], AUSTIN);

  assert.equal(screen.markets.length, EXPLORER_PAGE_SIZE);
  assert.equal(screen.total, 50);
  assert.equal(screen.nearCount, 40);
  assert.ok(screen.markets.every((entry) => entry.id.startsWith('near-')));
  assert.ok(screen.markets.every((entry) => typeof entry.distance === 'number'));
});

test('firstScreen matches what the browser ranks from the full list', () => {
  const records = Array.from({ length: 80 }, (_, index) =>
    market(`m-${index}`, 25 + ((index * 37) % 20), -120 + ((index * 53) % 40), {
      richness: (index * 7) % 5,
      verified: index % 3 === 0,
    })
  );
  const browser = recommendedOrder(withDistanceFrom(records, AUSTIN)).slice(0, EXPLORER_PAGE_SIZE);
  assert.deepEqual(
    firstScreen(records, AUSTIN).markets.map((entry) => entry.id),
    browser.map((entry) => entry.id)
  );
});

test('firstScreen without an origin keeps the order it was given and counts nobody as near', () => {
  const records = [market('rich', 1, 1, { richness: 9 }), market('plain', 2, 2, { richness: 9 })];
  const screen = firstScreen(records, null);
  assert.deepEqual(screen.markets.map((entry) => entry.id), ['rich', 'plain']);
  assert.equal(screen.nearCount, 0);
  assert.equal(screen.markets[0].distance, undefined);
});

test('roundCoordinate keeps two decimals', () => {
  assert.equal(roundCoordinate(30.267153), 30.27);
  assert.equal(roundCoordinate(-97.743057), -97.74);
});

test('the country filter leads with the reader\'s own country and is alphabetical with no location', () => {
  const records = [
    market('toronto', 43.65, -79.38, { country: 'Canada' }),
    market('austin', 30.25, -97.75, { country: 'United States' }),
    market('leeds', 53.8, -1.55, { country: 'United Kingdom' }),
    market('dallas', 32.78, -96.8, { country: 'United States' }),
    market('unplaced'),
  ];
  assert.deepEqual(countriesNearestFirst(withDistanceFrom(records, AUSTIN)), ['United States', 'Canada', 'United Kingdom']);
  assert.deepEqual(countriesNearestFirst(records), ['Canada', 'United Kingdom', 'United States']);
  assert.deepEqual(firstScreen(records, AUSTIN).countries, ['United States', 'Canada', 'United Kingdom']);
});
