import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FarmerMarket } from './api.ts';
import { EXPLORER_PAGE_SIZE, firstScreen } from './exploreFirstScreen.ts';
import {
  explorerMatches,
  explorerScreen,
  explorerScreenUrl,
  isOpeningView,
  parseExplorerParams,
  serverCanAnswer,
  type ExplorerQuery,
} from './explorerQuery.ts';
import { extractFilterOptions } from './filters.ts';
import { withDistanceFrom } from './marketSearch.ts';

const AUSTIN = { lat: 30.27, lon: -97.74 };
const OPENING: ExplorerQuery = { search: '', country: '', filters: [], sort: 'nearest', page: 1, today: 'Saturday' };
const ask = (changes: Partial<ExplorerQuery>): ExplorerQuery => ({ ...OPENING, ...changes });

function market(id: string, lat: number, lon: number, overrides: Partial<FarmerMarket> = {}): FarmerMarket {
  return { id, slug: id, name: id, location: { lat, lon }, ...overrides } as FarmerMarket;
}

const RECORDS: FarmerMarket[] = [
  market('zilker-honey-market', 30.26, -97.77, { city: 'Austin', country: 'United States', snap: true, richness: 80, weekdays: ['Saturday'] } as Partial<FarmerMarket>),
  market('barton-creek-market', 30.25, -97.8, { city: 'Austin', country: 'United States', richness: 40, weekdays: ['Sunday'] } as Partial<FarmerMarket>),
  market('dallas-honey-market', 32.78, -96.8, { city: 'Dallas', country: 'United States', snap: true, richness: 90, weekdays: ['Saturday'] } as Partial<FarmerMarket>),
  market('toronto-market', 43.65, -79.38, { city: 'Toronto', country: 'Canada', richness: 70 }),
  market('alamo-market', 29.42, -98.49, { city: 'San Antonio', country: 'United States', snap: true, richness: 10 }),
];
const ids = (markets: FarmerMarket[]) => markets.map((entry) => entry.id);

test('the opening view is the first screen, card for card', () => {
  assert.ok(isOpeningView(OPENING));
  assert.deepEqual(explorerScreen(RECORDS, AUSTIN, OPENING), firstScreen(RECORDS, AUSTIN));
  assert.deepEqual(explorerScreen(RECORDS, null, OPENING), firstScreen(RECORDS, null));
});

test('the server and the browser pick the same cards for a view', () => {
  for (const query of [
    ask({ search: 'honey' }),
    ask({ filters: ['snap'] }),
    ask({ search: 'market', filters: ['snap'], sort: 'name' }),
    ask({ country: 'Canada' }),
    ask({ sort: 'distance' }),
  ]) {
    const located = withDistanceFrom(RECORDS, AUSTIN);
    const categories = extractFilterOptions(located, 'Saturday', { keepEmpty: false });
    const inBrowser = explorerMatches(located, query, categories);
    const fromServer = explorerScreen(RECORDS, AUSTIN, query);
    assert.deepEqual(ids(fromServer.markets), ids(inBrowser), JSON.stringify(query));
    assert.equal(fromServer.total, inBrowser.length);
  }
});

test('a search ranks by relevance and nearness, a filter keeps the recommended order', () => {
  assert.deepEqual(ids(explorerScreen(RECORDS, AUSTIN, ask({ search: 'honey' })).markets), [
    'zilker-honey-market',
    'dallas-honey-market',
  ]);
  const snap = explorerScreen(RECORDS, AUSTIN, ask({ filters: ['snap'] }));
  assert.deepEqual(ids(snap.markets), ['zilker-honey-market', 'alamo-market', 'dallas-honey-market']);
  assert.equal(snap.total, 3);
  assert.equal(snap.nearCount, 1);
});

test('name order is alphabetical whatever the case', () => {
  const records = [market('b', 1, 1, { name: 'banana' }), market('a', 1, 1, { name: 'Apple' }), market('c', 1, 1, { name: 'cherry' })];
  assert.deepEqual(ids(explorerScreen(records, null, ask({ sort: 'name' })).markets), ['a', 'b', 'c']);
});

test('pages are cut from the same order and stop at the end', () => {
  const many = Array.from({ length: EXPLORER_PAGE_SIZE + 5 }, (_, index) =>
    market(`m${String(index).padStart(2, '0')}`, 30 + index / 100, -97)
  );
  const first = explorerScreen(many, AUSTIN, ask({ sort: 'distance' }));
  const second = explorerScreen(many, AUSTIN, ask({ sort: 'distance', page: 2 }));
  assert.equal(first.markets.length, EXPLORER_PAGE_SIZE);
  assert.equal(second.markets.length, 5);
  assert.equal(second.total, many.length);
  assert.equal(new Set([...ids(first.markets), ...ids(second.markets)]).size, many.length);
  assert.deepEqual(explorerScreen(many, AUSTIN, ask({ page: 3 })).markets, []);
});

test('each view has one address, and the opening view keeps the first screen address', () => {
  assert.equal(explorerScreenUrl(AUSTIN, OPENING), '/api/explore?lat=30.27&lon=-97.74');
  assert.equal(explorerScreenUrl(null, OPENING), '/api/explore');
  assert.equal(explorerScreenUrl(null, ask({ search: '  Honey,  FARM ' })), '/api/explore?q=honey+farm');
  assert.equal(
    explorerScreenUrl(AUSTIN, ask({ filters: ['snap', 'credit'], page: 2 })),
    explorerScreenUrl(AUSTIN, ask({ filters: ['credit', 'snap'], page: 2 }))
  );
  // The weekday only matters, and only splits the cache, under the Today filter.
  assert.equal(
    explorerScreenUrl(AUSTIN, ask({ filters: ['snap'], today: 'Monday' })),
    explorerScreenUrl(AUSTIN, ask({ filters: ['snap'], today: 'Friday' }))
  );
  assert.match(explorerScreenUrl(AUSTIN, ask({ filters: ['today'], today: 'Monday' })), /&f=today&day=Monday$/);
});

test('an address reads back to the view that wrote it', () => {
  for (const query of [
    OPENING,
    ask({ search: 'honey farm' }),
    ask({ filters: ['credit', 'snap'], sort: 'name', page: 3 }),
    ask({ filters: ['today'], today: 'Monday' }),
    ask({ country: 'Canada', sort: 'distance' }),
  ]) {
    const url = new URL(explorerScreenUrl(AUSTIN, query), 'https://example.test');
    const asked = parseExplorerParams(url.searchParams);
    assert.ok(asked.ok, url.search);
    assert.deepEqual(asked.origin, AUSTIN);
    assert.deepEqual(
      explorerScreen(RECORDS, asked.origin, asked.query),
      explorerScreen(RECORDS, AUSTIN, query),
      url.search
    );
  }
});

test('requests it does not understand are refused', () => {
  const refused = (search: string) => !parseExplorerParams(new URLSearchParams(search)).ok;
  assert.ok(refused('lat=30'));
  assert.ok(refused('lat=95&lon=0'));
  assert.ok(refused('lat=&lon='));
  assert.ok(refused('f=snap,nope'));
  assert.ok(refused('sort=random'));
  assert.ok(refused('page=0'));
  assert.ok(refused('page=1.5'));
  assert.ok(refused('page=100000'));
  assert.ok(refused('f=today'));
  assert.ok(refused('f=today&day=Someday'));
  assert.ok(refused(`q=${'a'.repeat(81)}`));
  assert.ok(refused('q=%21%21'));
  assert.ok(!refused(''));
  assert.ok(!refused('lat=30.27&lon=-97.74&q=honey&f=snap,today&day=Saturday&sort=name&page=2'));
});

test('the server is only asked what it answers the same way', () => {
  assert.ok(serverCanAnswer(OPENING));
  assert.ok(serverCanAnswer(ask({ search: 'honey', filters: ['snap'], page: 4 })));
  // No letters or digits: the dataset path treats this as its own view.
  assert.ok(!serverCanAnswer(ask({ search: '!!' })));
  assert.ok(!serverCanAnswer(ask({ search: 'a '.repeat(60) })));
  assert.ok(!serverCanAnswer(ask({ page: 5000 })));
});

test('Today means the weekday the reader is in', () => {
  const saturday = explorerScreen(RECORDS, AUSTIN, ask({ filters: ['today'], today: 'Saturday' }));
  const sunday = explorerScreen(RECORDS, AUSTIN, ask({ filters: ['today'], today: 'Sunday' }));
  assert.deepEqual(ids(saturday.markets), ['zilker-honey-market', 'dallas-honey-market']);
  assert.deepEqual(ids(sunday.markets), ['barton-creek-market']);
});
