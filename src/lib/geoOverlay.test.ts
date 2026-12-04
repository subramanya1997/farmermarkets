import assert from 'node:assert/strict';
import { test } from 'node:test';
import { placeAddedMarkets } from './geoOverlay.ts';
import type { GeoIndex } from './geoIndex.ts';

function index(): GeoIndex {
  return {
    generated_at: '2026-12-01T00:00:00Z',
    market_count: 4,
    states: [
      {
        code: 'CA', name: 'California', country_code: 'US', slug: 'california', market_count: 3, city_count: 2,
        cities: [
          { name: 'Oakland', slug: 'oakland', market_count: 2, market_slugs: ['grand-lake', 'old-oakland'] },
          { name: 'San José', slug: 'san-jose', market_count: 1, market_slugs: ['downtown-san-jose'] },
        ],
        uncategorized_slugs: [],
      },
      { code: 'ON', name: 'Ontario', country_code: 'CA', slug: 'ontario', market_count: 1, city_count: 1,
        cities: [{ name: 'Ottawa', slug: 'ottawa', market_count: 1, market_slugs: ['byward'] }], uncategorized_slugs: [] },
    ],
    unresolved: [],
  };
}

test('nothing to add returns the same index', () => {
  const base = index();
  assert.equal(placeAddedMarkets(base, []), base);
  assert.equal(placeAddedMarkets(base, [{ slug: 'old-oakland', city: 'Oakland', state: 'California' }]), base);
  assert.equal(placeAddedMarkets(base, [{ slug: 'somewhere', city: 'Paris', state: 'Atlantis' }]), base);
});

test('a market joins its city, by state name or code, without touching the base', () => {
  const base = index();
  const snapshot = JSON.stringify(base);
  const result = placeAddedMarkets(base, [
    { slug: 'jack-london-square', city: 'oakland', state: 'CA', countryCode: 'US' },
    { slug: 'berryessa', city: 'San Jose', state: 'California' },
  ]);
  assert.equal(JSON.stringify(base), snapshot);
  const california = result.states[0];
  assert.deepEqual(california.cities[0], { name: 'Oakland', slug: 'oakland', market_count: 3, market_slugs: ['grand-lake', 'jack-london-square', 'old-oakland'] });
  assert.deepEqual(california.cities[1].market_slugs, ['berryessa', 'downtown-san-jose']);
  assert.equal(california.market_count, 5);
  assert.equal(result.market_count, 6);
  assert.equal(result.states[1], base.states[1]);
});

test('a new city is listed on the state page, and a slug is placed once', () => {
  const result = placeAddedMarkets(index(), [
    { slug: 'emeryville-holiday', city: 'Emeryville', state: 'California' },
    { slug: 'emeryville-holiday', city: 'Oakland', state: 'California' },
    { slug: 'no-city', state: 'California' },
  ]);
  const california = result.states[0];
  assert.deepEqual(california.uncategorized_slugs, ['emeryville-holiday', 'no-city']);
  assert.equal(california.cities.length, 2);
  assert.equal(california.city_count, 2);
  assert.equal(california.market_count, 5);
});

test('the country decides between states that share a code', () => {
  const result = placeAddedMarkets(index(), [{ slug: 'ottawa-winter', city: 'Ottawa', state: 'ON', countryCode: 'CA' }]);
  assert.deepEqual(result.states[1].cities[0].market_slugs, ['byward', 'ottawa-winter']);
});
