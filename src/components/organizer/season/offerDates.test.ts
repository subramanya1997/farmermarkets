import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyOffer } from '../../../lib/seasonOffer.ts';
import { addMarketDates, firstMarketDay, removeMarketDate } from './offerDates.ts';

test('weekly series stays on the local weekday across daylight saving and merges existing dates', () => {
  assert.deepEqual(addMarketDates(['2027-03-14', '2027-04-01'], '2027-03-07', '2027-03-21', null, null), [
    '2027-03-07',
    '2027-03-14',
    '2027-03-21',
    '2027-04-01',
  ]);
  assert.deepEqual(addMarketDates([], '2028-02-29', '', '2028-02-29', '2028-02-29'), ['2028-02-29']);
});

test('weekly series rejects invalid dates, duplicates, overflow, reversed and out-of-season ranges', () => {
  assert.match(String(addMarketDates([], '2027-02-29', '', null, null)), /first date/);
  assert.match(String(addMarketDates(['2027-02-01'], '2027-02-01', '', null, null)), /already/);
  assert.match(String(addMarketDates([], '2027-02-01', '2039-02-01', null, null)), /366/);
  assert.match(String(addMarketDates([], '2027-02-01', '2027-01-01', null, null)), /later/);
  assert.match(String(addMarketDates([], '2027-02-01', '', '2027-02-02', null)), /season/);
  assert.match(String(addMarketDates([], '2027-02-01', '2027-02-08', null, '2027-02-07')), /season/);
});

test('removing a day clears its sold out rule for each type without altering the previous draft', () => {
  const offer = emptyOffer();
  offer.dates = ['2027-01-10', '2027-01-17'];
  offer.types = ['Food truck', 'Producer'].map((name) => ({ name, dailyCents: 0, reviewCents: 0, soldOut: offer.dates }));
  const next = removeMarketDate(offer, '2027-01-10');
  assert.deepEqual(next.dates, ['2027-01-17']);
  assert.deepEqual(
    next.types.map((type) => type.soldOut),
    [['2027-01-17'], ['2027-01-17']],
  );
  assert.equal(offer.types[0].soldOut.length, 2);
});

test('weekday shortcut starts on the first matching day and does not run past a short season', () => {
  assert.equal(firstMarketDay('2027-01-01', '2027-12-31', 'Sunday'), '2027-01-03');
  assert.equal(firstMarketDay('2027-01-03', '2027-01-03', 'Sunday'), '2027-01-03');
  assert.equal(firstMarketDay('2027-01-01', '2027-01-02', 'Sunday'), null);
  assert.equal(firstMarketDay('2027-01-01', '2027-12-31', 'Unknown'), null);
});
