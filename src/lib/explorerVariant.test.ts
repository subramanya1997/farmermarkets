import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EXPLORER_PATHS, PENDING_PLACE, isVariantPath, variantPath } from './explorerVariant.ts';
import { geoHintFromKey, geoHintKey } from './geoHint.ts';

test('each explorer page has its own copy for a place', () => {
  const place = geoHintKey({ lat: 30.27, lon: -97.74, city: 'Austin', region: 'TX', country: 'US' });
  assert.equal(variantPath('/', place), `/near/${place}`);
  assert.equal(variantPath('/markets', place), `/near/${place}/markets`);
  assert.equal(variantPath('/', PENDING_PLACE), '/near/pending');
  for (const pathname of EXPLORER_PATHS) assert.ok(isVariantPath(variantPath(pathname, place)));
});

test('the outline copy is never mistaken for a place', () => {
  assert.equal(geoHintFromKey(PENDING_PLACE), null);
});

test('a copy path has no extension, so the proxy sees every request for one', () => {
  // The proxy skips paths that end like a file name (see its matcher).
  const matcher = /^\/((?!_next\/|api\/|ingest\/|.*\.[^/]+$).*)$/;
  const place = geoHintKey({ lat: 30.27, lon: -97.74, city: 'St. Louis', region: 'MO', country: 'US' });
  assert.match(variantPath('/', place), matcher);
  assert.match(variantPath('/markets', place), matcher);
});

test('only the internal paths are refused by name', () => {
  assert.ok(isVariantPath('/near'));
  assert.ok(isVariantPath('/near/abc'));
  assert.ok(isVariantPath('/near/abc/markets'));
  assert.ok(!isVariantPath('/'));
  assert.ok(!isVariantPath('/markets'));
  assert.ok(!isVariantPath('/markets/near-me'));
  assert.ok(!isVariantPath('/nearby'));
});
