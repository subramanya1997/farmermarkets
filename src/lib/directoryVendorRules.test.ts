import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanText,
  cleanUrl,
  isIndexable,
  isPlaceholderProduct,
  cleanPlaceName,
  normalizeCountry,
  normalizeState,
  productCodesFor,
  seasonLabel,
  socialUrl,
  splitWebsite,
} from './directoryVendorRules.ts';

const products = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `Item ${i}` }));

test('indexable needs its own website, a real description, three products and a photo', () => {
  const rich = { website: 'https://farm.example/', products: products(3), description: 'x'.repeat(200), photoCount: 1 };
  assert.equal(isIndexable(rich), true);
  assert.equal(isIndexable({ ...rich, website: null }), false, 'no website of its own');
  assert.equal(isIndexable({ ...rich, description: 'Short.' }), false, 'no real description');
  assert.equal(isIndexable({ ...rich, products: products(2) }), false, 'too few products');
  assert.equal(isIndexable({ ...rich, photoCount: 0 }), false, 'no photo');
  assert.equal(isIndexable({ ...rich, hidden: true }), false, 'taken down');
});

test('a Facebook or Instagram "website" becomes that social link, never a duplicate', () => {
  const fb = { platform: 'facebook' as const, url: 'https://www.facebook.com/vangsgarden' };
  assert.deepEqual(splitWebsite('https://facebook.com/vangsgarden', [fb]), { website: null, socialProfiles: [fb] });
  assert.deepEqual(splitWebsite('https://www.instagram.com/farm/', [fb]), {
    website: null,
    socialProfiles: [{ platform: 'instagram', url: 'https://www.instagram.com/farm/' }, fb],
  });
  assert.deepEqual(splitWebsite('https://farm.example/', [fb]), { website: 'https://farm.example/', socialProfiles: [fb] });
  assert.deepEqual(splitWebsite(null, []), { website: null, socialProfiles: [] });
});

test('text and links are cleaned the way the site writes copy', () => {
  assert.equal(cleanText('  Fresh eggs – daily  '), 'Fresh eggs - daily');
  assert.equal(cleanText('   '), null);
  assert.equal(cleanUrl('www.gatheringtogetherfarm.com'), 'https://www.gatheringtogetherfarm.com/');
  assert.equal(cleanUrl(' '), null);
  assert.equal(cleanUrl('not a url'), null);
  assert.equal(cleanUrl('https://user:pw@farm.example'), null);
  assert.equal(socialUrl('instagram', '@gtfarm'), 'https://www.instagram.com/gtfarm');
  assert.equal(socialUrl('facebook', 'facebook.com/homemakegardens'), 'https://facebook.com/homemakegardens');
});

test('countries and states drop placeholders', () => {
  assert.equal(normalizeCountry('4', 'WA    '), 'United States');
  assert.equal(normalizeCountry('', 'BC'), 'Canada');
  assert.equal(normalizeCountry('United Kingdom', ''), 'United Kingdom');
  assert.equal(normalizeCountry('5', '0'), null);
  assert.equal(normalizeState('WA    '), 'WA');
  assert.equal(normalizeState('0'), null);
});

test('product codes come from categories and names', () => {
  assert.deepEqual(productCodesFor(['Vegetables & Herbs', 'Flowers'], ['Basil', 'Farm eggs', 'Wildflower honey']), [
    'fresh_produce',
    'eggs',
    'herbs',
    'flowers',
    'honey',
  ]);
  assert.deepEqual(productCodesFor([], ['Extra virgin olive oil', 'Balsamic vinegar']), ['oils_vinegars']);
  assert.deepEqual(productCodesFor([], []), []);
  assert.equal(isPlaceholderProduct('Other'), true);
  assert.equal(isPlaceholderProduct('Other greens'), false);
});

test('season labels use short month names', () => {
  assert.equal(seasonLabel(['jun', 'jul', 'aug', 'sep']), 'Jun to Sep');
  assert.equal(seasonLabel(['may', 'jun']), 'May, Jun');
  assert.equal(seasonLabel(['jun', 'jul', 'oct', 'nov']), 'Jun, Jul, Oct, Nov');
  assert.equal(seasonLabel(['aug']), 'Aug');
  assert.equal(seasonLabel(['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']), 'All year');
  assert.equal(seasonLabel([]), null);
  for (const label of [seasonLabel(['jun', 'jul', 'aug']), seasonLabel(['jun'])]) assert.doesNotMatch(label ?? '', /[–—]/);
});

test('all caps or all lowercase city names get normal capitals', () => {
  assert.equal(cleanPlaceName('PORTLAND'), 'Portland');
  assert.equal(cleanPlaceName('st. helens'), 'St. Helens');
  assert.equal(cleanPlaceName('WINSTON-SALEM'), 'Winston-Salem');
  assert.equal(cleanPlaceName('McMinnville'), 'McMinnville');
});
