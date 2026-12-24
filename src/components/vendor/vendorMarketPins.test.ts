import test from 'node:test';
import assert from 'node:assert/strict';
import type { DiscoveryHit } from '@/lib/vendorDiscovery';
import { marketFrame, vendorMarketPins } from './vendorMarketPins.ts';

const market: DiscoveryHit = {
  name: 'Market', slug: 'market', status: 'open', seasonId: null,
  weekdays: 'Sat', miles: 1, pin: { lat: 37.33, lon: -121.88 },
};

test('missing, suppressed and unrenderable coordinates never produce market pins', () => {
  const hidden = vendorMarketPins([
    { ...market, pin: undefined }, { ...market, suppress_map: true },
    { ...market, pin: { lat: Infinity, lon: 0 } }, { ...market, pin: { lat: 0, lon: 181 } },
    { ...market, pin: { lat: 90, lon: 0 } }, { ...market, pin: { lat: 0, lon: NaN } },
  ]);
  assert.deepEqual(hidden, []);
  assert.equal(marketFrame(hidden, market.pin), null);
});

test('shared venues stay distinct while only public map properties reach the layer', () => {
  const points = vendorMarketPins([
    { ...market, match: 'Private match reason' },
    { ...market, slug: 'other', status: 'directory' },
  ]);
  assert.deepEqual(points, [
    { ...market.pin, name: market.name, slug: market.slug, open: true },
    { ...market.pin, name: market.name, slug: 'other', open: false },
  ]);
  assert.deepEqual(marketFrame(points), [-121.88, 37.33, -121.88, 37.33]);
});

test('frames the latest results in longitude-latitude order, rounding the optional search center', () => {
  const pins = vendorMarketPins([market, { ...market, slug: 'east', pin: { lat: 37.52, lon: -121.56 } }]);
  assert.deepEqual(marketFrame(pins), [-121.88, 37.33, -121.56, 37.52]);
  assert.deepEqual(marketFrame(pins, { lat: 37.0212, lon: -122.01983 }), [-122.02, 37.02, -121.56, 37.52]);
  assert.equal(pins.length, 2);
});
