import assert from 'node:assert/strict';
import test from 'node:test';
import { countMarketDay, nextListedDay, type PublicHours } from './dashboardDay.ts';

const weekly: PublicHours = { schedules: [{ weekdays: ['saturday'], opens: '08:00', closes: '12:00' }] };
test('includes the current market day and respects schedule bounds', () => {
  assert.equal(nextListedDay(weekly, '2026-12-19')?.day, '2026-12-19');
  assert.equal(nextListedDay({ schedules: [{ ...weekly.schedules![0], end_date: '2026-12-18' }] }, '2026-12-17'), null);
  assert.equal(nextListedDay({}, '2026-12-17'), null);
  assert.equal(nextListedDay({ ...weekly, status: { value: 'temporarily_closed' } }, '2026-12-17'), null);
});
test('a winter season can cross New Year', () => {
  const season = { kind: 'annual_range', start: { month: 11 }, end: { month: 2 } } as const;
  assert.equal(nextListedDay({ ...weekly, season }, '2026-12-31')?.day, '2027-01-02');
  assert.equal(nextListedDay({ ...weekly, season }, '2026-07-01')?.day, '2026-11-07');
});
test('closures, special openings and modified hours override recurring hours', () => {
  const closed = { status: 'closed', start_date: '2026-12-19', end_date: '2026-12-26' } as const;
  assert.equal(nextListedDay({ ...weekly, exceptions: [closed] }, '2026-12-18')?.day, '2027-01-02');
  const changed = { status: 'modified_hours', start_date: '2026-12-19', opens: '10:00', closes: '13:00' } as const;
  assert.equal(nextListedDay({ ...weekly, exceptions: [changed] }, '2026-12-18')?.hours[0].opens, '10:00');
  assert.equal(nextListedDay({ exceptions: [{ ...changed, status: 'special_opening' }] }, '2026-12-18')?.day, '2026-12-19');
});

test('counts unique vendors with day assignments, attendance overrides and absences', () => {
  const roster = ['a', 'b', 'c', 'c', 'd', 'e'].map((id) => ({ id, days: ['sunday'] }));
  const totals = countMarketDay('2026-12-19', roster, new Set(['a', 'b']), [
    { vendorId: 'a', vendorStatus: 'not_coming', checkIn: null },
    { vendorId: 'c', vendorStatus: null, checkIn: 'present' },
    { vendorId: 'd', vendorStatus: 'coming', checkIn: null },
  ]);
  assert.deepEqual(totals, { expected: 3, assigned: 1, present: 1 });
});
