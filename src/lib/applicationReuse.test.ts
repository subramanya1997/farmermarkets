import assert from 'node:assert/strict';
import test from 'node:test';
import { applicationHistory, reusableFields, selectedConflicts, starterAnswers } from './applicationReuse.ts';
import { emptyOffer, type SeasonDecisions, type SeasonSubmission } from './seasonOffer.ts';
import { STARTER_QUESTIONS } from './seasonRules.ts';

const day = '2027-05-08';
const other = '2027-05-15';
const offer = { ...emptyOffer(), dates: [day, other] };
const markets = new Map(['A', 'B', 'C'].map((id) => [id, { id, name: id + ' Market' }]));
const submission: SeasonSubmission = {
  userId: 'owner',
  submittedAt: '2027-04-01T00:00:00Z',
  offer,
  request: {
    revision: 1,
    type: 'Vendor',
    stall: '10 × 10 ft',
    quantity: 2,
    products: ['Carrots', 'Kale'],
    lead: 'Private lead',
    phone: '5555555555',
    plan: 'Standard',
    dates: [day, other],
    agreed: true,
    signature: 'Signed',
    preference: 'Near the gate',
  },
  quote: { reviewCents: 1, membershipCents: 2, dailyCents: 3, discountCents: 4, totalCents: 5 },
  questions: STARTER_QUESTIONS,
  answers: {
    'starter-own-goods': false,
    'starter-sourcing': 'Local farms',
    'starter-power': true,
    'starter-other-markets': 'Market Z',
    'starter-space': 'Two stalls',
  },
};
const decisions: SeasonDecisions = { version: 1, dates: { [day]: 'approved', [other]: 'declined' }, products: {}, note: 'Review note' };
const source = { marketId: 'B', live: true, status: 'approved', submission, decisions };
const history = (rows: Parameters<typeof applicationHistory>[4]) => applicationHistory('owner', 'A', offer, STARTER_QUESTIONS, rows, markets);

test('only matching booth choices, products and standard answers leave a source submission', () => {
  const result = history([source]);
  assert.deepEqual(result.reusable, [
    {
      market: 'B Market',
      products: ['Carrots', 'Kale'],
      type: 'Vendor',
      stall: '10 × 10 ft',
      answers: { 'starter-own-goods': false, 'starter-sourcing': 'Local farms', 'starter-power': true },
    },
  ]);
  const changed = { ...offer, types: [], stalls: [] };
  const [reuse] = applicationHistory('owner', 'A', changed, [], [source], markets).reusable;
  assert.deepEqual(reuse, { market: 'B Market', products: ['Carrots', 'Kale'], type: '', stall: '', answers: {} });
});

test('custom consent and modified starter prompts are never carried in either direction', () => {
  const edited = { ...STARTER_QUESTIONS[1], help: 'By answering yes you agree to our terms.' };
  const custom = { ...edited, id: 'terms' };
  const past = { questions: [edited, custom], answers: { 'starter-own-goods': true, terms: true } };
  assert.deepEqual(starterAnswers([edited, custom], [past], false), {});
  assert.deepEqual(starterAnswers(STARTER_QUESTIONS, [past], true), {});
  assert.deepEqual(starterAnswers([edited], [submission], true), {});
});

test('other owners, the current market including merges, withdrawn, denied and unsigned applications are excluded', () => {
  markets.set('alias', markets.get('A')!);
  assert.deepEqual(
    history([
      { ...source, submission: { ...submission, userId: 'other' } },
      { ...source, marketId: 'A' },
      { ...source, marketId: 'alias' },
      { ...source, status: 'withdrawn' },
      { ...source, status: 'denied' },
      { ...source, submission: null },
      { ...source, status: 'pending', submission: { ...submission, request: { ...submission.request, signature: '' } } },
    ]),
    { reusable: [], conflicts: [] },
  );
});

test('only exact live approvals for selected days warn, across all markets without duplicate names', () => {
  const { conflicts } = history([source, source, { ...source, marketId: 'C' }]);
  assert.deepEqual(conflicts, [{ date: day, markets: ['B Market', 'C Market'] }]);
  assert.deepEqual(selectedConflicts(conflicts, [other]), []);
  assert.deepEqual(selectedConflicts(conflicts, [day, other]), conflicts);
  assert.deepEqual(selectedConflicts(conflicts, []), []);
  assert.deepEqual(
    history([
      { ...source, status: 'pending' },
      { ...source, status: 'waitlisted' },
      { ...source, live: false },
      { ...source, decisions: null },
      { ...source, decisions: { ...decisions, dates: { [day]: 'pending', '2027-05-22': 'approved' } } },
    ]).conflicts,
    [],
  );
});

test('only fill untouched gaps and protect draft fields, existing answers including false, and cleared values', () => {
  const [reuse] = history([source]).reusable;
  const request = { ...submission.request, type: '', products: [], stall: 'Trailer' };
  const answers = { 'starter-power': false };
  const edited = new Set(['request.products', 'starter-sourcing']);
  assert.deepEqual(reusableFields(reuse, request, answers, edited, false), {
    changes: { type: 'Vendor' },
    answers: { 'starter-own-goods': false },
  });
  assert.equal(reusableFields(reuse, request, answers, edited, true), null);
  assert.equal(reusableFields(reuse, submission.request, submission.answers, new Set(), false), null);
  assert.deepEqual(request.products, []);
});
