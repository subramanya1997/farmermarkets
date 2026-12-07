import assert from 'node:assert/strict';
import test from 'node:test';

const { isMarketIndexable, hasPlanningFacts } = await import('./marketIndexing.ts');

test('a bare name and address is not indexable', () => {
  assert.equal(isMarketIndexable({}), false);
  assert.equal(isMarketIndexable({ days: [], websites: [], phone_numbers: [], social_media: [] }), false);
  assert.equal(isMarketIndexable({ days: [' '], websites: null }), false, 'blank strings are not facts');
});

test('one fact a visitor can act on makes the page indexable', () => {
  assert.equal(isMarketIndexable({ days: ['Saturday'] }), true);
  assert.equal(isMarketIndexable({ websites: ['https://market.example/'] }), true);
  assert.equal(isMarketIndexable({ phone_numbers: ['555-0100'] }), true);
  assert.equal(isMarketIndexable({ social_media: ['https://www.instagram.com/market'] }), true);
  assert.equal(hasPlanningFacts({ days: ['Saturday'] }), true);
});

test('a listing dropped from its register and possibly closed is not indexable, whatever it lists', () => {
  assert.equal(isMarketIndexable({ unverified: true, days: ['Saturday'], websites: ['https://market.example/'] }), false);
});

test('a verified, first-party or organizer-claimed listing is always indexable', () => {
  assert.equal(isMarketIndexable({ verified: true }), true);
  assert.equal(isMarketIndexable({ first_party: { operations: {} } }), true);
  assert.equal(isMarketIndexable({ organizer: { verified: true } }), true);
  assert.equal(isMarketIndexable({ unverified: true, organizer: { verified: true } }), true, 'the organizer outranks the old register');
});
