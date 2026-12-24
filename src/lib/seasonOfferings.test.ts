import test from 'node:test';
import assert from 'node:assert/strict';
import { approvedOffering, offeringSelection, postingChoices } from './seasonOfferings.ts';

const selection = offeringSelection({
  dates: { '2027-01-03': 'approved', '2027-01-10': 'approved', '2027-01-17': 'declined', '2027-01-24': 'pending', '2027-04-04': 'approved' },
  products: { Peas: 'approved', Plums: 'pending', Basil: 'declined' },
  note: 'Private',
  version: 3,
  reviewedBy: 'private',
})!;
const post = { startsOn: '2027-01-10', endsOn: '2027-01-10', items: [{ name: 'Peas' }] };

test('posting choices are only future approved dates in range and approved products', () => {
  assert.deepEqual(postingChoices(selection, '2027-01-10'), { dates: ['2027-01-10'], products: ['Peas'] });
  assert.equal(approvedOffering(selection, post), true);
  assert.equal(approvedOffering(selection, { ...post, endsOn: '2027-01-17' }), false);
});

test('later date/product corrections suppress the entire post, including notes', () => {
  assert.equal(approvedOffering({ ...selection, dates: [] }, post), false);
  assert.equal(approvedOffering({ ...selection, products: [] }, post), false);
  assert.equal(approvedOffering(selection, { ...post, items: [...post.items, { name: 'Basil' }] }), false);
});

test('legacy records retain date ranges and freely selected items', () => {
  assert.equal(approvedOffering(offeringSelection(null), { ...post, endsOn: '2027-01-17' }), true);
});
