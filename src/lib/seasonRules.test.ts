import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRODUCT_CODES } from './listingEdits.ts';
import {
  STARTER_QUESTIONS,
  acceptedCategories,
  answerText,
  applicationWindow,
  categoryStandings,
  checkAnswers,
  defaultCategory,
  nextSeasonName,
  plusOneYear,
  questionId,
  readCategories,
  readQuestions,
  seasonDetailsSchema,
  seasonQuestionsSchema,
  suggestAnswers,
  waitlistOrder,
  type SeasonQuestion,
} from './seasonRules.ts';
import { applicationDecision } from './vendorRules.ts';

test('a market that set nothing up gets the starter form, and it is a valid form', () => {
  assert.equal(readQuestions(null), STARTER_QUESTIONS);
  assert.equal(readQuestions('garbage'), STARTER_QUESTIONS);
  assert.deepEqual(readQuestions([]), []);
  assert.ok(seasonQuestionsSchema.safeParse(STARTER_QUESTIONS).success);
});

test('choice questions need two different choices', () => {
  const base = { id: 'q', label: 'Pick a size', required: true };
  assert.equal(seasonQuestionsSchema.safeParse([{ ...base, type: 'single', options: ['One'] }]).success, false);
  assert.equal(seasonQuestionsSchema.safeParse([{ ...base, type: 'multi', options: ['One', 'one'] }]).success, false);
  assert.equal(seasonQuestionsSchema.safeParse([{ ...base, type: 'single', options: ['One', 'Two'] }]).success, true);
  assert.equal(seasonQuestionsSchema.safeParse([{ ...base, type: 'short' }, { ...base, type: 'long' }]).success, false, 'ids must be unique');
});

test('custom question ids are unique and never look like starter ids', () => {
  assert.equal(questionId('Do you need a tent?', []), 'do-you-need-a-tent');
  assert.equal(questionId('Do you need a tent?', ['do-you-need-a-tent']), 'do-you-need-a-tent-2');
  assert.ok(!questionId('Starter products', []).startsWith('starter-'));
});

const FORM: SeasonQuestion[] = [
  { id: 'a', type: 'short', label: 'Farm name', required: true },
  { id: 'b', type: 'single', label: 'Stall size', required: true, options: ['Small', 'Large'] },
  { id: 'c', type: 'multi', label: 'Extras', required: false, options: ['Power', 'Water'] },
  { id: 'd', type: 'yesno', label: 'Organic?', required: true },
  { id: 'e', type: 'number', label: 'Years selling', required: false },
];

test('answers are fitted to their questions and required gaps are reported', () => {
  const { answers, issues } = checkAnswers(FORM, { a: '  Green   Farm ', b: 'Huge', c: ['Water', 'Wifi'], d: false, e: '12', zzz: 'dropped' });
  assert.deepEqual(answers, { a: 'Green Farm', c: ['Water'], d: false, e: 12 });
  assert.deepEqual(issues, [{ path: 'answers.b', message: 'Answer this one' }]);
});

test('"No" is an answer, and a bad number is called out', () => {
  assert.deepEqual(checkAnswers([FORM[3]], { d: false }).issues, []);
  assert.deepEqual(checkAnswers([FORM[4]], { e: 'lots' }).issues, [{ path: 'answers.e', message: 'Enter a number' }]);
  assert.equal(answerText(false), 'No');
  assert.equal(answerText(['Power', 'Water']), 'Power, Water');
});

test('earlier answers are suggested by starter id or by the same wording and type', () => {
  const here: SeasonQuestion[] = [
    STARTER_QUESTIONS[0],
    { id: 'tent', type: 'yesno', label: 'Do you bring your own tent?', required: true },
    { id: 'size', type: 'single', label: 'Stall size', required: true, options: ['Small', 'Large'] },
  ];
  const elsewhere: SeasonQuestion[] = [
    STARTER_QUESTIONS[0],
    { id: 'own-tent', type: 'yesno', label: 'do you bring your own tent', required: false },
    { id: 'stall', type: 'single', label: 'Stall size', required: true, options: ['Small', 'Huge'] },
  ];
  const suggested = suggestAnswers(here, [{ questions: elsewhere, answers: { 'starter-products': 'Eggs and honey', 'own-tent': true, stall: 'Huge' } }]);
  assert.deepEqual(suggested, { 'starter-products': 'Eggs and honey', tent: true }, 'a choice this form lacks is not suggested');
});

test('categories: open by default, limited to a list, full at the cap', () => {
  assert.equal(acceptedCategories(readCategories(null)).length, PRODUCT_CODES.length);
  const limited = readCategories({ limited: true, allowed: ['honey', 'baked_goods'], caps: { baked_goods: 2 } });
  assert.deepEqual(acceptedCategories(limited), ['baked_goods', 'honey']);
  assert.deepEqual(categoryStandings(limited, { baked_goods: 2, honey: 5 }), [
    { code: 'baked_goods', approved: 2, cap: 2, full: true },
    { code: 'honey', approved: 5, cap: null, full: false },
  ]);
  assert.equal(defaultCategory(limited, ['eggs', 'honey']), 'honey');
  assert.equal(defaultCategory(limited, ['eggs']), null);
  assert.equal(readCategories({ limited: true, allowed: [] }).limited, false, 'limited to nothing reads as open');
});

test('the application window is inclusive on both ends', () => {
  const season = { applicationsOpenOn: '2027-02-01', applicationsCloseOn: '2027-03-15' };
  assert.equal(applicationWindow(season, '2027-01-31'), 'not_yet');
  assert.equal(applicationWindow(season, '2027-02-01'), 'open');
  assert.equal(applicationWindow(season, '2027-03-15'), 'open');
  assert.equal(applicationWindow(season, '2027-03-16'), 'closed');
  assert.equal(applicationWindow({ applicationsOpenOn: null, applicationsCloseOn: null }, '2027-01-01'), 'open');
});

test('next season: the year moves on, in the name and in the dates', () => {
  assert.equal(nextSeasonName('2026 season', '2026-12-08'), '2027 season');
  assert.equal(nextSeasonName('Summer 2026', '2026-12-08'), 'Summer 2027');
  assert.equal(nextSeasonName('Main season', '2026-12-08'), '2027 Main season');
  assert.equal(plusOneYear('2026-05-02'), '2027-05-02');
  assert.equal(plusOneYear('2028-02-29'), '2029-02-28');
  assert.equal(plusOneYear(null), null);
});

test('season dates must be in order', () => {
  const ok = seasonDetailsSchema.safeParse({ name: '2027 season', starts_on: '2027-05-01', ends_on: '2027-10-30', applications_open_on: '', applications_close_on: '' });
  assert.ok(ok.success);
  assert.equal(ok.success && ok.data.applications_open_on, null);
  assert.equal(seasonDetailsSchema.safeParse({ name: '2027 season', starts_on: '2027-05-01', ends_on: '2027-04-01' }).success, false);
});

test('the wait-list runs by position, then by who was put on it first', () => {
  const at = (day: number) => new Date(Date.UTC(2026, 0, day));
  const line = waitlistOrder([
    { id: 'c', waitlistPosition: null, decidedAt: at(3), createdAt: at(1) },
    { id: 'b', waitlistPosition: 2, decidedAt: at(9), createdAt: at(1) },
    { id: 'a', waitlistPosition: 1, decidedAt: at(8), createdAt: at(1) },
  ]);
  assert.deepEqual(line.map((row) => [row.id, row.place]), [['a', 1], ['b', 2], ['c', 3]]);
});

test('a wait-listed application can be approved or denied, like a pending one', () => {
  assert.deepEqual(applicationDecision(true, 'waitlisted'), { to: 'approved', removing: false });
  assert.deepEqual(applicationDecision(false, 'waitlisted'), { to: 'denied', removing: false });
  assert.equal(applicationDecision(true, 'approved'), null);
});
