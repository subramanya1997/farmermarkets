import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyOffer, quoteSeason, marketDay } from '../../lib/seasonOffer.ts';
import { STARTER_QUESTIONS } from '../../lib/seasonRules.ts';
import { initialRequest, starterPrefills, updateRequest } from './seasonRequest.ts';

const offer = {
  ...emptyOffer(),
  timezone: 'America/Los_Angeles',
  dates: ['2027-01-03', '2027-01-10', '2027-01-17'],
  types: [
    { name: 'Farmer', reviewCents: 0, dailyCents: 5000, soldOut: [] },
    { name: 'Truck', reviewCents: 1500, dailyCents: 11500, soldOut: ['2027-01-17'] },
  ],
};
const today = '2027-01-10';
const signed = { ...initialRequest(offer, 1, today), type: 'Farmer', dates: offer.dates, products: ['Peas'], signature: 'Mira', agreed: true };

test('mark a date past using local calendar midnight, including across seasonal clock changes', () => {
  assert.equal(marketDay(offer.timezone, new Date('2027-01-10T07:59:59Z')), '2027-01-09');
  assert.equal(marketDay(offer.timezone, new Date('2027-06-10T07:00:00Z')), '2027-06-10');
});

test('resume keeps relevant answers but removes expired dates and consent', () => {
  const next = initialRequest(offer, 2, today, signed);
  assert.equal(next.revision, 2);
  assert.deepEqual(next.dates, offer.dates.slice(1));
  assert.deepEqual(next.products, signed.products);
  assert.equal(next.agreed, false);
  assert.equal(next.signature, '');
});

test('changing type clears the sold-out date and resets consent before repricing', () => {
  const next = updateRequest(offer, signed, { type: 'Truck' }, today);
  assert.deepEqual(next.dates, [today]);
  assert.equal(next.agreed, false);
  assert.equal(next.signature, '');
  assert.equal(quoteSeason(offer, next)?.totalCents, 13000);
});

test('renewal prefills editable contact and space without old dates, special requests, or consent', () => {
  const offerWithChoices = {
    ...offer,
    stalls: ['Tent', 'Truck'],
    plans: [
      { name: 'Weekly', discountCents: 0 },
      { name: 'Monthly', discountCents: 500 },
    ],
  };
  const previous = { ...signed, preference: 'By a tap', quantity: 3, stall: 'Tent', plan: 'Weekly' };
  const next = initialRequest(offerWithChoices, 2, today, undefined, { lead: 'Mira', phone: '5555555555', previous });
  assert.equal(next.lead, 'Mira');
  assert.equal(next.phone, '5555555555');
  assert.equal(next.stall, 'Tent');
  assert.equal(next.type, 'Farmer');
  assert.deepEqual(next.products, ['Peas']);
  assert.deepEqual(next.dates, []);
  assert.equal(next.agreed, false);
  assert.equal(next.quantity, 1);
  assert.equal(next.preference, '');
  assert.equal(next.plan, '');
});

test('copied starter questions can reuse the current product list and exact space choice', () => {
  const request = { ...signed, products: ['Peas', 'Beets'], stall: '10 × 10 ft' };
  assert.deepEqual(starterPrefills(STARTER_QUESTIONS, request), {
    'starter-products': 'Peas, Beets',
    'starter-space': 'One 10 by 10 stall',
  });
  assert.equal(starterPrefills(STARTER_QUESTIONS, { ...request, stall: 'Food truck' })['starter-space'], 'A truck or trailer spot');
  assert.equal(starterPrefills(STARTER_QUESTIONS, { ...request, quantity: 2 })['starter-space'], 'Two stalls');
});

test('custom wording, ambiguous sizes and unlisted choices never receive a guessed answer', () => {
  const questions = STARTER_QUESTIONS.map((q) => (q.id === 'starter-products' ? { ...q, label: 'Who is the grower?' } : q));
  assert.deepEqual(starterPrefills(questions, { ...signed, stall: 'Large' }), {});
  assert.deepEqual(
    starterPrefills(
      questions.map((q) => ({ ...q, options: ['Small', 'Large'] })),
      { ...signed, stall: 'Truck' },
    ),
    {},
  );
});
