import test from 'node:test';
import assert from 'node:assert/strict';
import type { SeasonDecisions } from './seasonOffer.ts';
import { approvedSeasonDates, estimateForDates } from './seasonOffer.ts';
import { editSeasonReview, STALE_REVIEW } from './seasonReviewRules.ts';

test('the approved estimate uses signed unit prices and counts fixed fees once', () => {
  const fees = { reviewCents: 1000, membershipCents: 0, dailyCents: 3500, discountCents: 0 };
  assert.equal(estimateForDates(fees, 3), 11500);
  assert.equal(estimateForDates(fees, 2), 8000);
  assert.equal(estimateForDates({ ...fees, membershipCents: 500, discountCents: 400 }, 2), 7700);
  assert.equal(estimateForDates(fees, 0), 1000);
});

const request = { dates: ['2027-01-10', '2027-01-17'], products: ['Soup', 'Juice'] };
const submittedAt = '2026-12-23T22:00:00.000Z';
const now = new Date('2026-12-24T22:00:00.000Z');
const previous: SeasonDecisions = {
  dates: { '2027-01-10': 'pending', '2027-01-17': 'pending' },
  products: { Soup: 'approved', Juice: 'pending' },
  note: '', version: 0,
};
const patch = {
  version: 0, submittedAt,
  dates: [['2027-01-10', 'approved']],
  products: [['Juice', 'declined']],
  note: '  Bring soup only.  ',
};
const change = (input: unknown) => editSeasonReview({ request, submittedAt }, previous, input, 'owner', now);

test('review a product and a Sunday together without changing the other decisions', () => {
  const result = change(patch);
  assert.ok(result.ok);
  assert.deepEqual(result.decisions, {
    dates: { '2027-01-10': 'approved', '2027-01-17': 'pending' },
    products: { Soup: 'approved', Juice: 'declined' },
    note: 'Bring soup only.', reviewedAt: now.toISOString(), reviewedBy: 'owner', version: 1,
  });
  assert.deepEqual(approvedSeasonDates(result.decisions), ['2027-01-10']);
  assert.deepEqual(approvedSeasonDates(previous), []);
  assert.equal(approvedSeasonDates(null), null);
});

test('reject a stale manager view or the same version on a fresh submission', () => {
  for (const stale of [{ version: 1 }, { submittedAt: now.toISOString() }]) {
    assert.deepEqual(change({ ...patch, ...stale }), { ok: false, error: STALE_REVIEW });
  }
});

test('review cannot invent dates or products, repeat choices, forge the actor, or write an invalid status', () => {
  for (const extra of [
    { dates: [['2027-01-24', 'approved']] },
    { products: [['Toast', 'approved']] },
    { products: [['Soup', 'approved'], ['Soup', 'declined']] },
    { reviewedBy: 'another-owner' },
    { products: [['Soup', 'whatever']] },
    { note: 'x'.repeat(1001) },
  ]) {
    assert.equal(change({ ...patch, ...extra }).ok, false);
  }
});
