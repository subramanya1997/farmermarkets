import test from 'node:test';
import assert from 'node:assert/strict';
import {
  activeAssignments,
  allowedOn,
  rosterDays,
  assignStall,
  attendanceTally,
  autoFill,
  autoLabel,
  cleanPlan,
  dayChanges,
  dayOutcome,
  expectedOn,
  hereToday,
  flatStalls,
  layoutOnMap,
  makeRow,
  marketDaysBefore,
  marketDaysFrom,
  marketWeekdayCodes,
  nextRowName,
  placeRowsNear,
  renameRow,
  resizeRow,
  resolveDay,
  rowLengthMeters,
  rowShapes,
  vendorMatches,
  type AssignmentRecord,
  type StallLayout,
  type StallRow,
} from './stallRules.ts';
import { layoutProblem, readStallLayout } from './stallLayoutSchema.ts';

// 2026-12-12 and 2026-12-19 are Saturdays, 2026-12-13 is a Sunday.
const SAT = '2026-12-12';
const NEXT_SAT = '2026-12-19';
const SUN = '2026-12-13';

function layoutOf(...counts: number[]): StallLayout {
  const rows: StallRow[] = [];
  for (const count of counts) rows.push(makeRow(nextRowName(rows), count));
  return { rows };
}

test('rows are named A, B ... and stalls numbered from the row name', () => {
  assert.equal(nextRowName([]), 'A');
  assert.equal(nextRowName([{ name: 'A' }, { name: 'b' }]), 'C');
  assert.equal(autoLabel('A', 2), 'A3');
  assert.equal(autoLabel('North', 0), 'North 1');
  const row = makeRow('A', 3);
  assert.deepEqual(row.stalls.map((stall) => stall.label), ['A1', 'A2', 'A3']);
  assert.equal(new Set(row.stalls.map((stall) => stall.id)).size, 3);
});

test('resizing a row keeps the stalls that stay, so vendors stay put', () => {
  const row = makeRow('A', 3);
  const longer = resizeRow(row, 5);
  assert.deepEqual(longer.stalls.slice(0, 3).map((stall) => stall.id), row.stalls.map((stall) => stall.id));
  assert.deepEqual(longer.stalls.map((stall) => stall.label), ['A1', 'A2', 'A3', 'A4', 'A5']);
  assert.equal(resizeRow(longer, 2).stalls.length, 2);
  assert.equal(resizeRow(row, 0).stalls.length, 1);
});

test('renaming a row relabels automatic labels and keeps edited ones', () => {
  const row = makeRow('A', 3);
  row.stalls[1].label = 'Corner';
  const renamed = renameRow(row, 'C');
  assert.deepEqual(renamed.stalls.map((stall) => stall.label), ['C1', 'Corner', 'C3']);
});

test('a stored layout is read back, and junk reads as an empty layout', () => {
  const layout = layoutOf(2, 2);
  assert.equal(layoutProblem(layout), null);
  assert.equal(readStallLayout(JSON.parse(JSON.stringify(layout))).rows.length, 2);
  assert.deepEqual(readStallLayout({ rows: 'nope' }), { rows: [] });
  assert.equal(typeof layoutProblem({ rows: [{ id: 'x', name: '', stalls: [] }] }), 'string');
});

test('rows placed near the pin get one rectangle per stall, end to end', () => {
  const layout = placeRowsNear(layoutOf(4, 4), { lat: 44.33, lon: -72.17 });
  assert.equal(layoutOnMap(layout), true);
  assert.equal(layoutOnMap(layoutOf(2)), false);
  const [first, second] = layout.rows;
  assert.notDeepEqual(first.map, second.map);
  const shapes = rowShapes(first);
  assert.equal(shapes.length, 4);
  assert.deepEqual(shapes.map((shape) => shape.stallId), first.stalls.map((stall) => stall.id));
  for (const shape of shapes) assert.deepEqual(shape.ring[0], shape.ring[shape.ring.length - 1]);
  // Four 10 ft stalls are about 12.2 m long.
  assert.ok(Math.abs(rowLengthMeters(first) - 12.19) < 0.05);
  assert.deepEqual(rowShapes(layoutOf(2).rows[0]), []);
});

test('a day is the weekday default with that day’s changes on top', () => {
  const records: AssignmentRecord[] = [
    { stallId: 's1', vendorId: 'v1', weekday: 'saturday', day: null },
    { stallId: 's2', vendorId: 'v2', weekday: 'saturday', day: null },
    { stallId: 's1', vendorId: 'v9', weekday: 'sunday', day: null },
    // On the 12th v2 moves to s3 and s1 is emptied.
    { stallId: 's3', vendorId: 'v2', weekday: null, day: SAT },
    { stallId: 's2', vendorId: null, weekday: null, day: SAT },
    { stallId: 's1', vendorId: null, weekday: null, day: SAT },
  ];
  const changed = resolveDay(records, SAT);
  assert.deepEqual(changed.plan, { s3: 'v2' });
  assert.deepEqual(changed.changed.sort(), ['s1', 's2', 's3']);
  assert.deepEqual(resolveDay(records, NEXT_SAT).plan, { s1: 'v1', s2: 'v2' });
  assert.deepEqual(resolveDay(records, SUN).plan, { s1: 'v9' });
});

test('a vendor moved for one day leaves their usual stall', () => {
  const records: AssignmentRecord[] = [
    { stallId: 's1', vendorId: 'v1', weekday: 'saturday', day: null },
    { stallId: 's4', vendorId: 'v1', weekday: null, day: SAT },
  ];
  assert.deepEqual(resolveDay(records, SAT).plan, { s4: 'v1' });
});

test('day changes are the difference between the default and the day', () => {
  const base = { s1: 'v1', s2: 'v2' };
  const plan = { s1: 'v2', s3: 'v1' };
  const changes = dayChanges(base, plan).sort((a, b) => a.stallId.localeCompare(b.stallId));
  assert.deepEqual(changes, [
    { stallId: 's1', vendorId: 'v2' },
    { stallId: 's2', vendorId: null },
    { stallId: 's3', vendorId: 'v1' },
  ]);
  assert.deepEqual(dayChanges(base, { ...base }), []);
});

test('assigning swaps, moves and empties without doubling a vendor', () => {
  const plan = { s1: 'v1', s2: 'v2' };
  assert.deepEqual(assignStall(plan, 's1', 'v2'), { s1: 'v2', s2: 'v1' });
  assert.deepEqual(assignStall(plan, 's3', 'v1'), { s2: 'v2', s3: 'v1' });
  assert.deepEqual(assignStall(plan, 's1', 'v3'), { s1: 'v3', s2: 'v2' });
  assert.deepEqual(assignStall(plan, 's1', null), { s2: 'v2' });
  assert.deepEqual(assignStall(plan, 's1', 'v1'), plan);
  assert.deepEqual(plan, { s1: 'v1', s2: 'v2' });
});

test('auto-fill places waiting vendors for that weekday and never moves anyone', () => {
  const layout = layoutOf(3);
  const [a1, a2, a3] = layout.rows[0].stalls.map((stall) => stall.id);
  const vendors = [
    { id: 'zed', name: 'Zed Farm', days: ['saturday'] },
    { id: 'amy', name: 'Amy Bakes', days: [] },
    { id: 'sun', name: 'Sunday Only', days: ['sunday'] },
    { id: 'set', name: 'Already Set', days: ['saturday'] },
  ];
  const filled = autoFill(layout, { [a2]: 'set' }, vendors, 'saturday');
  assert.deepEqual(filled.plan, { [a1]: 'amy', [a2]: 'set', [a3]: 'zed' });
  assert.equal(filled.placed, 2);
  assert.equal(filled.left, 0);

  const tight = autoFill(layoutOf(1), {}, vendors, 'saturday');
  assert.equal(tight.placed, 1);
  assert.equal(tight.left, 2);
});

test('a plan drops stalls and vendors that are gone', () => {
  const cleaned = cleanPlan({ s1: 'v1', s2: 'v1', s3: 'gone', old: 'v2' }, new Set(['s1', 's2', 's3']), new Set(['v1', 'v2']));
  assert.deepEqual(cleaned, { s1: 'v1' });
});

test('market weekdays come from the listing, then the plan, then applications', () => {
  assert.deepEqual(marketWeekdayCodes(['Saturday'], ['sunday'], [['monday']]), ['saturday']);
  assert.deepEqual(marketWeekdayCodes([], ['sunday', null], [['monday']]), ['sunday']);
  assert.deepEqual(marketWeekdayCodes([], [], [['wednesday'], ['monday']]), ['monday', 'wednesday']);
  assert.deepEqual(marketWeekdayCodes([], [], []), []);
});

test('upcoming and past market days follow the weekdays', () => {
  assert.deepEqual(marketDaysFrom('2026-12-08', ['saturday'], 2), [SAT, NEXT_SAT]);
  assert.deepEqual(marketDaysFrom(SAT, ['saturday'], 1), [SAT]);
  assert.deepEqual(marketDaysBefore(SAT, ['saturday'], 2), ['2026-11-28', '2026-12-05']);
  assert.deepEqual(marketDaysFrom('2026-12-08', [], 2), ['2026-12-08', '2026-12-09']);
});

test('what a vendor said wins over the days on their application', () => {
  assert.equal(expectedOn(['saturday'], SAT, null), true);
  assert.equal(expectedOn(['saturday'], SUN, null), false);
  assert.equal(expectedOn([], SUN, null), true);
  assert.equal(expectedOn(['saturday'], SAT, 'not_coming'), false);
  assert.equal(expectedOn(['saturday'], SUN, 'coming'), true);
});

test('a no-show is an absence nobody was told about', () => {
  assert.equal(dayOutcome({ vendorStatus: null, checkIn: 'present' }), 'present');
  assert.equal(dayOutcome({ vendorStatus: 'not_coming', checkIn: 'present' }), 'present');
  assert.equal(dayOutcome({ vendorStatus: 'not_coming', checkIn: 'absent' }), 'called_off');
  assert.equal(dayOutcome({ vendorStatus: 'not_coming', checkIn: null }), 'called_off');
  assert.equal(dayOutcome({ vendorStatus: 'coming', checkIn: 'absent' }), 'no_show');
  assert.equal(dayOutcome({ vendorStatus: null, checkIn: null }), 'unchecked');

  const tally = attendanceTally([
    { vendorId: 'v1', day: '2026-11-28', vendorStatus: null, vendorNote: null, checkIn: 'absent' },
    { vendorId: 'v1', day: '2026-12-05', vendorStatus: null, vendorNote: null, checkIn: 'absent' },
    { vendorId: 'v1', day: SAT, vendorStatus: null, vendorNote: null, checkIn: 'present' },
    { vendorId: 'v2', day: SAT, vendorStatus: 'not_coming', vendorNote: 'Away', checkIn: null },
  ]);
  assert.deepEqual(tally.get('v1'), { present: 1, noShows: 2, calledOff: 0, noShowDays: ['2026-12-05', '2026-11-28'] });
  assert.deepEqual(tally.get('v2'), { present: 0, noShows: 0, calledOff: 1, noShowDays: [] });
});

test('stall search matches every word across name, products and stall label', () => {
  const vendor = { name: 'Orchard Lane', products: ['Fruits and vegetables'], items: ['Apples', 'Cider'] };
  assert.equal(vendorMatches(vendor, 'B1', ''), true);
  assert.equal(vendorMatches(vendor, 'B1', 'cider'), true);
  assert.equal(vendorMatches(vendor, 'B1', 'orchard apples'), true);
  assert.equal(vendorMatches(vendor, 'B1', 'b1'), true);
  assert.equal(vendorMatches(vendor, 'B1', 'honey'), false);
  assert.equal(vendorMatches(vendor, 'B1', 'cider honey'), false);
});

test('stalls flatten in walking order', () => {
  const layout = layoutOf(2, 1);
  assert.deepEqual(flatStalls(layout).map((stall) => `${stall.rowName}:${stall.label}:${stall.order}`), ['A:A1:0', 'A:A2:1', 'B:B1:2']);
});

test('explicit dates override repeating defaults, including the empty schedule', () => {
  const exact = { approvedDates: [SAT] };
  const empty = { approvedDates: [] };
  const legacy = { approvedDates: null };
  assert.equal(allowedOn(exact, SAT), true);
  assert.equal(allowedOn(exact, NEXT_SAT), false);
  assert.equal(allowedOn(exact, null), false);
  assert.equal(allowedOn(empty, SAT), false);
  assert.equal(allowedOn(empty, null), false);
  assert.equal(allowedOn(legacy, SAT), true);
  assert.equal(allowedOn(legacy, null), true);
});

test('withdrawn, inactive and unapproved assignments cannot displace a vendor or reserve a space', () => {
  const roster = [{ id: 'truck', approvedDates: [SAT] }, { id: 'farm', approvedDates: null }];
  const active = activeAssignments([
    { stallId: 'A', vendorId: 'farm', weekday: 'saturday', day: null },
    { stallId: 'B', vendorId: 'truck', weekday: 'saturday', day: null },
    { stallId: 'A', vendorId: 'truck', weekday: null, day: NEXT_SAT },
    { stallId: 'B', vendorId: 'truck', weekday: null, day: SAT },
    { stallId: 'C', vendorId: 'gone', weekday: 'saturday', day: null },
    { stallId: 'A', vendorId: null, weekday: null, day: SAT },
  ], roster);
  assert.deepEqual(resolveDay(active, SAT).plan, { B: 'truck' });
  assert.deepEqual(resolveDay(active, NEXT_SAT).plan, { A: 'farm' });
});

test('date pickers include special openings and deduplicate exact and recurring market days', () => {
  const exact = { approvedDates: [SAT, SUN] };
  const mixed = [exact, { approvedDates: null }];
  assert.deepEqual(rosterDays([exact], SAT, ['saturday'], 4), [SAT, SUN]);
  assert.deepEqual(rosterDays(mixed, SAT, ['saturday'], 3), [SAT, SUN, NEXT_SAT]);
  assert.deepEqual(rosterDays(mixed, NEXT_SAT, ['saturday'], 2, 14, true), [SAT, SUN]);
  assert.deepEqual(rosterDays([], SAT, ['saturday'], 2), [SAT, NEXT_SAT]);
});

test('Here today is independent of a layout, excludes stale and self-reported arrivals and projects only public identifiers', () => {
  const truck = {
    slug: 'soup-truck', name: 'Soup Truck', approvedDates: [SAT], day: SAT, checkIn: 'present',
    lead: 'Private', phone: '555', signature: 'Private', note: 'Private', vendorStatus: 'coming',
  };
  const rows = [
    truck,
    { ...truck, name: 'Orchard', slug: 'orchard', approvedDates: null },
    { ...truck, slug: 'yesterday', day: SUN },
    { ...truck, slug: 'withdrawn', approvedDates: [] },
    { ...truck, slug: 'no-show', checkIn: 'absent' },
    { ...truck, slug: 'self-report', checkIn: null },
    { ...truck, slug: 'no-profile', name: null },
    truck,
  ];
  assert.deepEqual(hereToday(rows, SAT), [{ name: 'Orchard', slug: 'orchard' }, { name: 'Soup Truck', slug: 'soup-truck' }]);
  assert.deepEqual(hereToday([{ ...truck, checkIn: null }], SAT), []);
  assert.deepEqual(hereToday(rows, NEXT_SAT), []);
});
