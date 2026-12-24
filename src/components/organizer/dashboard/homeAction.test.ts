import assert from 'node:assert/strict';
import test from 'node:test';
import type { HomeSeason } from '@/lib/setupChecklist';
import { homeAction } from './homeAction.ts';

const intake = { accepting: true, season: null, shared: false };
const start = { intake, waiting: 0, hasRoster: false, checkInToday: false, unassigned: false };
const season: HomeSeason = {
  id: 'id', name: 'Spring', next: false, hasDates: true, window: 'open', applicationsOpenOn: null,
  paused: false, draft: false, privateDraft: false, published: true,
};

test('new markets start at season dates, then go directly to the draft application', () => {
  assert.equal(homeAction(start).action, 'season');
  assert.equal(homeAction(start).editor, '/season');
  const draft = { ...season, next: true, draft: true, privateDraft: true, published: false, window: 'closed' as const };
  const work = homeAction({ ...start, intake: { ...intake, season: draft } });
  assert.equal(work.action, 'season');
  assert.equal(work.editor, '/season?season=next&tab=application');
  assert.equal(work.open, false);
});

test('an open application prompts sharing only until vendor activity or sharing is recorded', () => {
  const open = { ...start, intake: { ...intake, season } };
  assert.equal(homeAction(open).action, 'share');
  assert.equal(homeAction({ ...open, hasRoster: true }).action, 'none');
  assert.equal(homeAction({ ...open, intake: { ...open.intake, shared: true } }).action, 'none');
  assert.equal(homeAction({ ...start, hasRoster: true }).setup, false);
});

test('closed, paused, scheduled and draft forms never offer a link', () => {
  for (const state of [
    { paused: true }, { draft: true, published: false }, { window: 'closed' as const }, { window: 'not_yet' as const },
  ]) {
    const work = homeAction({ ...start, intake: { ...intake, season: { ...season, ...state } } });
    assert.equal(work.action, 'season');
    assert.equal(work.open, false);
  }
  const paused = homeAction({ ...start, intake: { ...intake, season, accepting: false } });
  assert.equal(paused.action, 'checklist');
  assert.equal(paused.open, false);
});

test('today’s check-in leads, then waiting applications, then missing stall assignments', () => {
  const work = { ...start, hasRoster: true, unassigned: true };
  assert.equal(homeAction(work).action, 'assign');
  assert.equal(homeAction({ ...work, waiting: 2 }).action, 'review');
  assert.equal(homeAction({ ...work, waiting: 2, checkInToday: true }).action, 'checkin');
});
