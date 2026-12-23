import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';
import { EXPLORE_BOOTSTRAP_SCRIPT, firstScreenUrl } from './exploreBootstrap.ts';
import { encodeGeoHint, geoHintFromCookieString } from './geoHint.ts';

interface Page {
  cookie?: string;
  search?: string;
  storage?: Record<string, string>;
}

/** Run the inline script in a stand-in page and report what it asked for. */
function run({ cookie = '', search = '', storage = {} }: Page) {
  const asked: string[] = [];
  const links: unknown[] = [];
  const window: { __fmFirstScreen?: { url: string; promise: Promise<unknown> } } = {};
  vm.runInNewContext(EXPLORE_BOOTSTRAP_SCRIPT, {
    window,
    document: { cookie, createElement: () => ({}), head: { appendChild: (link: unknown) => links.push(link) } },
    location: { search },
    localStorage: { getItem: (key: string) => storage[key] ?? null },
    fetch: (url: string) => {
      asked.push(url);
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ markets: [], eagerPhotos: [{ srcSet: '/a.webp 640w', sizes: '100vw' }] }),
      });
    },
  });
  return { asked, links, early: window.__fmFirstScreen };
}

test('asks for the same URL the explorer will, from the edge hint', () => {
  const cookie = `theme=dark; fm_geo=${encodeURIComponent(encodeGeoHint({ lat: 30.27, lon: -97.74, city: 'Austin', region: 'TX', country: 'US' }))}`;
  const { asked, early } = run({ cookie });
  const hint = geoHintFromCookieString(cookie);
  assert.ok(hint);
  assert.deepEqual(asked, [firstScreenUrl(hint)]);
  assert.equal(early?.url, '/api/explore?lat=30.27&lon=-97.74');
});

test('preloads the first cards\' photos once the answer is in', async () => {
  const { links, early } = run({ cookie: 'fm_geo=30.27%7C-97.74%7CAustin%7CTX%7CUS' });
  await early?.promise;
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(links, [
    { rel: 'preload', as: 'image', imageSrcset: '/a.webp 640w', imageSizes: '100vw', fetchPriority: 'high' },
  ]);
});

test('falls back to a lookup from the last hour, rounded like the hook rounds it', () => {
  const storage = {
    user_location: JSON.stringify({ lat: 30.2672, lon: -97.7431, city: 'Austin' }),
    user_location_timestamp: String(Date.now() - 60_000),
  };
  assert.deepEqual(run({ storage }).asked, [firstScreenUrl({ lat: 30.27, lon: -97.74 })]);
});

test('asks nothing without a location, with a stale one, or with a broken one', () => {
  assert.deepEqual(run({}).asked, []);
  assert.deepEqual(
    run({ storage: { user_location: JSON.stringify({ lat: 30.27, lon: -97.74 }), user_location_timestamp: String(Date.now() - 2 * 3_600_000) } }).asked,
    []
  );
  assert.deepEqual(run({ cookie: 'fm_geo=nonsense' }).asked, []);
  assert.deepEqual(run({ cookie: 'fm_geo=0%7C0%7CNull%20Island' }).asked, []);
  assert.deepEqual(run({ cookie: 'fm_geo=%E0%A4%A' }).asked, []);
  assert.deepEqual(run({ storage: { user_location: '{not json', user_location_timestamp: String(Date.now()) } }).asked, []);
});

test('leaves a search landing alone', () => {
  const cookie = 'fm_geo=30.27%7C-97.74%7CAustin%7CTX%7CUS';
  assert.deepEqual(run({ cookie, search: '?search=tomatoes' }).asked, []);
  assert.equal(run({ cookie, search: '?utm_source=x' }).asked.length, 1);
});
