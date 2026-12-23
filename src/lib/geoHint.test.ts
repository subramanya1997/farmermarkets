import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  GEO_HINT_COOKIE,
  countryName,
  encodeGeoHint,
  geoHintFromCookieString,
  geoHintFromHeaders,
  parseGeoHint,
  regionName,
} from './geoHint.ts';

function headers(values: Record<string, string>) {
  return { get: (name: string) => values[name] ?? null };
}

test('reads the platform headers and rounds to city precision', () => {
  const hint = geoHintFromHeaders(
    headers({
      'x-vercel-ip-latitude': '30.267153',
      'x-vercel-ip-longitude': '-97.743057',
      'x-vercel-ip-city': 'Austin',
      'x-vercel-ip-country-region': 'TX',
      'x-vercel-ip-country': 'us',
    })
  );
  assert.deepEqual(hint, { lat: 30.27, lon: -97.74, city: 'Austin', region: 'TX', country: 'US' });
});

test('decodes the city and keeps separators out of it', () => {
  const hint = geoHintFromHeaders(
    headers({
      'x-vercel-ip-latitude': '-23.55',
      'x-vercel-ip-longitude': '-46.63',
      'x-vercel-ip-city': 'S%C3%A3o%20Paulo%7C%3B',
    })
  );
  assert.equal(hint?.city, 'São Paulo');
});

test('no headers, bad numbers and 0,0 give no hint', () => {
  assert.equal(geoHintFromHeaders(headers({})), null);
  assert.equal(
    geoHintFromHeaders(headers({ 'x-vercel-ip-latitude': 'abc', 'x-vercel-ip-longitude': '10' })),
    null
  );
  assert.equal(
    geoHintFromHeaders(headers({ 'x-vercel-ip-latitude': '0', 'x-vercel-ip-longitude': '0' })),
    null
  );
  assert.equal(
    geoHintFromHeaders(headers({ 'x-vercel-ip-latitude': '95', 'x-vercel-ip-longitude': '10' })),
    null
  );
});

test('a hint survives the cookie round trip', () => {
  const hint = { lat: 30.27, lon: -97.74, city: 'Austin', region: 'TX', country: 'US' };
  const value = encodeGeoHint(hint);
  assert.equal(value, '30.27|-97.74|Austin|TX|US');
  assert.deepEqual(parseGeoHint(value), hint);
  assert.deepEqual(
    geoHintFromCookieString(`theme=dark; ${GEO_HINT_COOKIE}=${encodeURIComponent(value)}; other=1`),
    hint
  );
});

test('a missing or broken cookie gives no hint', () => {
  assert.equal(geoHintFromCookieString(''), null);
  assert.equal(geoHintFromCookieString('theme=dark'), null);
  assert.equal(geoHintFromCookieString(`${GEO_HINT_COOKIE}=nonsense`), null);
  assert.equal(geoHintFromCookieString(`${GEO_HINT_COOKIE}=%E0%A4%A`), null);
  assert.equal(parseGeoHint('0|0|Null Island'), null);
});

test('a hint with only coordinates still parses', () => {
  assert.deepEqual(parseGeoHint('51.51|-0.13|||'), { lat: 51.51, lon: -0.13 });
});

test('spells out United States regions only', () => {
  assert.equal(regionName({ region: 'TX', country: 'US' }), 'Texas');
  assert.equal(regionName({ region: 'ENG', country: 'GB' }), undefined);
  assert.equal(regionName({ country: 'US' }), undefined);
  assert.equal(countryName('US'), 'United States');
  assert.equal(countryName(undefined), undefined);
});
