import test from 'node:test';
import assert from 'node:assert/strict';
import { applicationHref, listedNow, missingCategory, missingQuestions, nextVisits } from './vendorDashboard.ts';
import type { VendorMarketDay } from './stalls';
import type { AnswerLine } from './vendors';

const market = { id: '1', slug: 'town-hall', name: 'Town Hall' };
const season = { configured: false, id: 'next', name: 'Spring', status: 'upcoming' as const };
const question = { id: 'space', label: 'Space needed?', type: 'number' as const, required: true };
const answers: AnswerLine[] = [
  { question, value: null },
  { question: { ...question, id: 'optional', required: false }, value: null },
  { question: { ...question, id: 'power', type: 'yesno' }, value: false },
  { question: { ...question, id: 'chairs' }, value: 0 },
];
const pending = { market, status: 'pending' as const, past: false, answers, needsCategory: true };

test('only missing required fields prompt, including for a waitlisted vendor', () => {
  assert.equal(missingQuestions(pending), 1);
  assert.equal(missingQuestions({ ...pending, status: 'waitlisted' }), 1);
  assert.equal(missingCategory(pending), true);
  assert.equal(missingCategory({ ...pending, needsCategory: false }), false);
  assert.equal(missingQuestions({ ...pending, answers: answers.slice(1) }), 0);
});

test('history, removed markets, and decisions do not prompt for application answers', () => {
  for (const change of [{ past: true }, { market: null }, { status: 'withdrawn' }, { status: 'denied' }, { status: 'approved' }] as const) {
    assert.equal(missingQuestions({ ...pending, ...change }), 0);
    assert.equal(missingCategory({ ...pending, ...change }), false);
  }
});

test('application links keep the season even when two seasons overlap', () => {
  assert.equal(applicationHref({ market, season }), '/vendor/markets/apply?market=town-hall&season=next');
  assert.equal(applicationHref({ market, season: null }), '/vendor/markets/apply?market=town-hall');
  assert.equal(applicationHref({ market: null, season }), '/vendor/markets');
});

test('daily tools are for current approvals only', () => {
  const approved = { market, season: null, status: 'approved' as const, past: false };
  assert.ok(listedNow(approved));
  assert.ok(!listedNow({ ...approved, season }));
  assert.ok(!listedNow({ ...approved, past: true }));
  assert.ok(!listedNow({ ...approved, status: 'pending' }));
  assert.ok(!listedNow({ ...approved, market: null }));
});

test('Home keeps call-offs editable and shows at most two upcoming visits, one per market', () => {
  const day = (date: string, usual: boolean, said: VendorMarketDay['said'] = null) => ({ day: date, usual, said, note: null, stall: null });
  const visit = (...days: VendorMarketDay[]) => ({ market, hasLayout: false, days });
  const visits = nextVisits([
    visit(day('2026-12-22', true)),
    visit(day('2026-12-15', false), day('2026-12-18', false, 'coming')),
    visit(day('2026-12-16', true, 'not_coming'), day('2026-12-17', true)),
    visit(),
  ]);
  assert.deepEqual(
    visits.map((entry) => entry.days.map((d) => d.day)),
    [['2026-12-16'], ['2026-12-18']],
  );
  assert.deepEqual(nextVisits([visit(day('2026-12-15', false))]), []);
});
