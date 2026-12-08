/**
 * The rules of stalls as small pure functions: what a layout may hold, how a
 * weekly default and one-day changes add up to the plan for a day, how
 * assigning, swapping and auto-fill work, where a row sits on the map, and
 * how attendance reads. No database or framework imports, so the organizer's
 * screens, the public stall map and node tests all share one set of rules.
 */
import { z } from 'zod';
import { addDays, weekdayOf } from './offeringDays.ts';

export const WEEKDAY_CODES = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const;
export type WeekdayCode = (typeof WEEKDAY_CODES)[number];

export const WEEKDAY_LABEL: Record<string, string> = {
  monday: 'Monday',
  tuesday: 'Tuesday',
  wednesday: 'Wednesday',
  thursday: 'Thursday',
  friday: 'Friday',
  saturday: 'Saturday',
  sunday: 'Sunday',
};

/* ------------------------------------------------------------------ *
 * Layout
 * ------------------------------------------------------------------ */

export const STALL_FEATURES = ['power', 'shade', 'water', 'corner', 'vehicle'] as const;
export type StallFeature = (typeof STALL_FEATURES)[number];

export const FEATURE_LABEL: Record<StallFeature, string> = {
  power: 'Power',
  shade: 'Shade',
  water: 'Water',
  corner: 'Corner',
  vehicle: 'Vehicle space',
};

export const MAX_ROWS = 40;
export const MAX_STALLS_PER_ROW = 60;
export const MAX_STALLS = 400;
export const DEFAULT_STALL_FEET = 10;

/** Stall fronts an organizer can pick, in feet. The depth is 10 unless typed. */
export const STALL_WIDTHS = [5, 8, 10, 12, 15, 20, 30] as const;

export interface Stall {
  id: string;
  label: string;
  /** Feet along the row. */
  width: number;
  /** Feet front to back. */
  depth: number;
  features: StallFeature[];
  note?: string;
}

export interface RowPlacement {
  /** Where the row starts (the outer edge of its first stall). */
  lat: number;
  lon: number;
  /** Compass direction the row runs in, degrees clockwise from north. */
  bearing: number;
}

export interface StallRow {
  id: string;
  name: string;
  stalls: Stall[];
  map?: RowPlacement;
}

export interface StallLayout {
  rows: StallRow[];
}

export const EMPTY_LAYOUT: StallLayout = { rows: [] };

const ID = z.string().regex(/^[a-z0-9]{4,16}$/);

const line = (max: number) =>
  z
    .string()
    .transform((value) => value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim())
    .pipe(z.string().max(max));

const feet = z.number().min(3).max(100);

const stallSchema = z.object({
  id: ID,
  label: line(12).pipe(z.string().min(1, 'Every stall needs a label')),
  width: feet.default(DEFAULT_STALL_FEET),
  depth: feet.default(DEFAULT_STALL_FEET),
  features: z
    .array(z.enum(STALL_FEATURES))
    .max(STALL_FEATURES.length)
    .default([])
    .transform((list) => STALL_FEATURES.filter((feature) => list.includes(feature))),
  note: line(120)
    .optional()
    .transform((value) => value || undefined),
});

const rowSchema = z.object({
  id: ID,
  name: line(24).pipe(z.string().min(1, 'Every row needs a name')),
  stalls: z.array(stallSchema).min(1, 'A row needs at least one stall').max(MAX_STALLS_PER_ROW),
  map: z
    .object({
      lat: z.number().min(-90).max(90),
      lon: z.number().min(-180).max(180),
      bearing: z.number().min(0).max(360),
    })
    .optional(),
});

export const stallLayoutSchema = z
  .object({ rows: z.array(rowSchema).max(MAX_ROWS, `A layout can have up to ${MAX_ROWS} rows`) })
  .superRefine((layout, ctx) => {
    const stalls = layout.rows.flatMap((row) => row.stalls);
    if (stalls.length > MAX_STALLS) ctx.addIssue({ code: 'custom', message: `A layout can have up to ${MAX_STALLS} stalls` });
    const ids = new Set<string>();
    for (const id of [...layout.rows.map((row) => row.id), ...stalls.map((stall) => stall.id)]) {
      if (ids.has(id)) ctx.addIssue({ code: 'custom', message: 'Something went wrong with this layout. Reload the page and try again.' });
      ids.add(id);
    }
    const labels = new Set<string>();
    for (const stall of stalls) {
      const key = stall.label.toLowerCase();
      if (labels.has(key)) {
        ctx.addIssue({ code: 'custom', message: `Two stalls are labelled ${stall.label}. Give each stall its own label.` });
        return;
      }
      labels.add(key);
    }
  });

/** A stored layout, re-validated; an unreadable one reads as empty. */
export function readStallLayout(stored: unknown): StallLayout {
  const parsed = stallLayoutSchema.safeParse(stored);
  return parsed.success ? parsed.data : EMPTY_LAYOUT;
}

export function newId(): string {
  let id = '';
  while (id.length < 8) id += Math.random().toString(36).slice(2);
  return id.slice(0, 8);
}

/** "A", "B", ... "Z", "AA", "AB": the next unused row name. */
export function nextRowName(rows: readonly Pick<StallRow, 'name'>[]): string {
  const used = new Set(rows.map((row) => row.name.trim().toUpperCase()));
  for (let n = 0; n < 26 * 27; n += 1) {
    const name = n < 26 ? String.fromCharCode(65 + n) : String.fromCharCode(64 + Math.floor(n / 26)) + String.fromCharCode(65 + (n % 26));
    if (!used.has(name)) return name;
  }
  return `Row ${rows.length + 1}`;
}

/** The label a stall gets on its own: row name and position ("A3", or "North 3" for a longer name). */
export function autoLabel(rowName: string, index: number): string {
  const name = rowName.trim();
  return name.length <= 2 ? `${name}${index + 1}` : `${name.slice(0, 8)} ${index + 1}`;
}

export function makeRow(name: string, count: number, width = DEFAULT_STALL_FEET): StallRow {
  return {
    id: newId(),
    name,
    stalls: Array.from({ length: count }, (_, index) => ({
      id: newId(),
      label: autoLabel(name, index),
      width,
      depth: DEFAULT_STALL_FEET,
      features: [],
    })),
  };
}

/** Add or drop stalls at the end of a row; the ones that stay keep their ids, so their vendors stay put. */
export function resizeRow(row: StallRow, count: number): StallRow {
  const target = Math.max(1, Math.min(MAX_STALLS_PER_ROW, Math.round(count)));
  if (target <= row.stalls.length) return { ...row, stalls: row.stalls.slice(0, target) };
  const last = row.stalls[row.stalls.length - 1];
  const added = Array.from({ length: target - row.stalls.length }, (_, offset) => ({
    id: newId(),
    label: autoLabel(row.name, row.stalls.length + offset),
    width: last?.width ?? DEFAULT_STALL_FEET,
    depth: last?.depth ?? DEFAULT_STALL_FEET,
    features: [] as StallFeature[],
  }));
  return { ...row, stalls: [...row.stalls, ...added] };
}

/** Rename a row: stalls still carrying their automatic label follow the new name, edited labels are kept. */
export function renameRow(row: StallRow, name: string): StallRow {
  return {
    ...row,
    name,
    stalls: row.stalls.map((stall, index) => (stall.label === autoLabel(row.name, index) ? { ...stall, label: autoLabel(name, index) } : stall)),
  };
}

export interface FlatStall extends Stall {
  rowId: string;
  rowName: string;
  /** Position in the whole layout, the order a check-in walk follows. */
  order: number;
}

export function flatStalls(layout: StallLayout): FlatStall[] {
  const list: FlatStall[] = [];
  for (const row of layout.rows) {
    for (const stall of row.stalls) list.push({ ...stall, rowId: row.id, rowName: row.name, order: list.length });
  }
  return list;
}

export function stallCount(layout: StallLayout): number {
  return layout.rows.reduce((sum, row) => sum + row.stalls.length, 0);
}

/** "10 x 10 ft", or "20 x 10 ft" for a double. */
export function stallSize(stall: Pick<Stall, 'width' | 'depth'>): string {
  return `${stall.width} x ${stall.depth} ft`;
}

/** The first problem with a layout in plain words, or null when it can be saved. */
export function layoutProblem(layout: unknown): string | null {
  const parsed = stallLayoutSchema.safeParse(layout);
  return parsed.success ? null : (parsed.error.issues[0]?.message ?? 'Check the layout and try again.');
}

/* ------------------------------------------------------------------ *
 * Rows on the real map
 * ------------------------------------------------------------------ */

const FEET = 0.3048;
const METERS_PER_DEGREE = 111_320;

/** Move a point `meters` in a compass direction. Flat-earth maths, exact enough across a car park. */
export function offsetPoint(at: { lat: number; lon: number }, meters: number, bearing: number): { lat: number; lon: number } {
  const angle = (bearing * Math.PI) / 180;
  return {
    lat: at.lat + (meters * Math.cos(angle)) / METERS_PER_DEGREE,
    lon: at.lon + (meters * Math.sin(angle)) / (METERS_PER_DEGREE * Math.cos((at.lat * Math.PI) / 180)),
  };
}

/** Compass direction from one point to another, 0 to 360. */
export function bearingBetween(from: { lat: number; lon: number }, to: { lat: number; lon: number }): number {
  const north = (to.lat - from.lat) * METERS_PER_DEGREE;
  const east = (to.lon - from.lon) * METERS_PER_DEGREE * Math.cos((from.lat * Math.PI) / 180);
  if (Math.abs(north) < 1e-9 && Math.abs(east) < 1e-9) return 90;
  return ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360;
}

export function rowLengthMeters(row: Pick<StallRow, 'stalls'>): number {
  return row.stalls.reduce((sum, stall) => sum + stall.width * FEET, 0);
}

/** Where a placed row ends: the handle an organizer drags to turn it. */
export function rowEnd(row: StallRow): { lat: number; lon: number } | null {
  return row.map ? offsetPoint(row.map, rowLengthMeters(row), row.map.bearing) : null;
}

export interface StallShape {
  stallId: string;
  /** Closed ring of [lon, lat] corners. */
  ring: [number, number][];
  center: [number, number];
}

/** Each stall of a placed row as a rectangle on the ground, laid end to end along the row. */
export function rowShapes(row: StallRow): StallShape[] {
  if (!row.map) return [];
  const { bearing } = row.map;
  const shapes: StallShape[] = [];
  let along = 0;
  for (const stall of row.stalls) {
    const width = stall.width * FEET;
    const half = (stall.depth * FEET) / 2;
    const start = offsetPoint(row.map, along, bearing);
    const end = offsetPoint(row.map, along + width, bearing);
    const corners = [
      offsetPoint(start, half, bearing - 90),
      offsetPoint(end, half, bearing - 90),
      offsetPoint(end, half, bearing + 90),
      offsetPoint(start, half, bearing + 90),
    ];
    const middle = offsetPoint(row.map, along + width / 2, bearing);
    shapes.push({
      stallId: stall.id,
      ring: [...corners, corners[0]].map((corner) => [corner.lon, corner.lat]),
      center: [middle.lon, middle.lat],
    });
    along += width;
  }
  return shapes;
}

/**
 * A starting spot for every row that is not on the map yet: side by side
 * across the market's pin, running east, an aisle apart. The organizer drags
 * them from there.
 */
export function placeRowsNear(layout: StallLayout, pin: { lat: number; lon: number }): StallLayout {
  const aisle = 6;
  const unplaced = layout.rows.filter((row) => !row.map).length;
  let index = 0;
  return {
    rows: layout.rows.map((row) => {
      if (row.map) return row;
      const south = (index - (unplaced - 1) / 2) * aisle;
      index += 1;
      const lane = offsetPoint(pin, south, 180);
      const start = offsetPoint(lane, rowLengthMeters(row) / 2, 270);
      return { ...row, map: { lat: start.lat, lon: start.lon, bearing: 90 } };
    }),
  };
}

export function layoutOnMap(layout: StallLayout): boolean {
  return layout.rows.some((row) => row.map);
}

/* ------------------------------------------------------------------ *
 * Assignments
 * ------------------------------------------------------------------ */

/** A stored assignment: `weekday` for the repeating default, `day` for one calendar day. */
export interface AssignmentRecord {
  stallId: string;
  vendorId: string | null;
  weekday: string | null;
  day: string | null;
}

/** Stall id to vendor id. */
export type StallPlan = Record<string, string>;

/** The repeating plan for one weekday. */
export function defaultPlan(records: readonly AssignmentRecord[], weekday: string): StallPlan {
  const plan: StallPlan = {};
  for (const record of records) {
    if (record.weekday === weekday && record.vendorId) plan[record.stallId] = record.vendorId;
  }
  return plan;
}

/**
 * The plan for one calendar day: the weekday's default with that day's
 * changes on top. A vendor moved for the day leaves their usual stall, so
 * nobody is in two places.
 */
export function resolveDay(records: readonly AssignmentRecord[], day: string): { plan: StallPlan; changed: string[] } {
  const plan = defaultPlan(records, weekdayOf(day));
  const changes = records.filter((record) => record.day === day);
  const touched = new Set(changes.map((change) => change.stallId));
  for (const change of changes) {
    if (!change.vendorId) continue;
    for (const [stallId, vendorId] of Object.entries(plan)) {
      if (vendorId === change.vendorId && !touched.has(stallId)) delete plan[stallId];
    }
  }
  for (const change of changes) {
    if (change.vendorId) plan[change.stallId] = change.vendorId;
    else delete plan[change.stallId];
  }
  return { plan, changed: [...touched] };
}

/** The one-day changes that turn the weekday's default into `plan`. */
export function dayChanges(base: StallPlan, plan: StallPlan): { stallId: string; vendorId: string | null }[] {
  const changes: { stallId: string; vendorId: string | null }[] = [];
  for (const stallId of new Set([...Object.keys(base), ...Object.keys(plan)])) {
    if (base[stallId] !== plan[stallId]) changes.push({ stallId, vendorId: plan[stallId] ?? null });
  }
  return changes;
}

export function stallOfVendor(plan: StallPlan, vendorId: string): string | null {
  return Object.keys(plan).find((stallId) => plan[stallId] === vendorId) ?? null;
}

/**
 * Put a vendor in a stall. Whoever was there moves to the stall the vendor
 * came from (a swap), or becomes unassigned when the vendor had none.
 * `vendorId` null empties the stall.
 */
export function assignStall(plan: StallPlan, stallId: string, vendorId: string | null): StallPlan {
  const next = { ...plan };
  const previous = next[stallId];
  if (!vendorId) {
    delete next[stallId];
    return next;
  }
  if (previous === vendorId) return next;
  const from = stallOfVendor(next, vendorId);
  if (from) {
    if (previous) next[from] = previous;
    else delete next[from];
  }
  next[stallId] = vendorId;
  return next;
}

/** A vendor comes on this weekday when their application names it, or names no days at all. */
export function attendsOn(days: readonly string[], weekday: string): boolean {
  return days.length === 0 || days.includes(weekday);
}

/**
 * One-tap fill: every vendor who comes on this weekday and has no stall gets
 * the next empty one, in layout order. Vendors already placed never move.
 */
export function autoFill(
  layout: StallLayout,
  plan: StallPlan,
  vendors: readonly { id: string; name: string; days: readonly string[] }[],
  weekday: string,
): { plan: StallPlan; placed: number; left: number } {
  const next = { ...plan };
  const placedIds = new Set(Object.values(next));
  const waiting = vendors
    .filter((vendor) => !placedIds.has(vendor.id) && attendsOn(vendor.days, weekday))
    .sort((a, b) => a.name.localeCompare(b.name));
  const empty = flatStalls(layout).filter((stall) => !next[stall.id]);
  const placed = Math.min(waiting.length, empty.length);
  for (let index = 0; index < placed; index += 1) next[empty[index].id] = waiting[index].id;
  return { plan: next, placed, left: waiting.length - placed };
}

/** Drop anything pointing at a stall or vendor that is gone, and a vendor's second stall. */
export function cleanPlan(plan: StallPlan, stallIds: ReadonlySet<string>, vendorIds: ReadonlySet<string>): StallPlan {
  const next: StallPlan = {};
  const seen = new Set<string>();
  for (const [stallId, vendorId] of Object.entries(plan)) {
    if (!stallIds.has(stallId) || !vendorIds.has(vendorId) || seen.has(vendorId)) continue;
    seen.add(vendorId);
    next[stallId] = vendorId;
  }
  return next;
}

/* ------------------------------------------------------------------ *
 * Market days
 * ------------------------------------------------------------------ */

/**
 * The weekdays a market runs on, best source first: its listing, then the
 * weekdays that have a stall plan, then the days its vendors applied for.
 * Empty means "any day" to the callers below.
 */
export function marketWeekdayCodes(
  listed: readonly string[],
  planned: readonly (string | null)[],
  vendorDays: readonly (readonly string[])[],
): WeekdayCode[] {
  const pick = (values: readonly (string | null)[]) => {
    const lower = new Set(values.map((value) => (value ?? '').toLowerCase()));
    return WEEKDAY_CODES.filter((code) => lower.has(code));
  };
  const fromListing = pick(listed);
  if (fromListing.length) return fromListing;
  const fromPlan = pick(planned);
  if (fromPlan.length) return fromPlan;
  return pick(vendorDays.flat());
}

/** The next `count` market days from `from` on, looking up to `horizon` days ahead. */
export function marketDaysFrom(from: string, weekdays: readonly string[], count: number, horizon = 60): string[] {
  const days: string[] = [];
  for (let offset = 0; offset < horizon && days.length < count; offset += 1) {
    const day = addDays(from, offset);
    if (weekdays.length === 0 || weekdays.includes(weekdayOf(day))) days.push(day);
  }
  return days;
}

/** The most recent `count` market days before `before`, oldest first. */
export function marketDaysBefore(before: string, weekdays: readonly string[], count: number, horizon = 30): string[] {
  const days: string[] = [];
  for (let offset = 1; offset <= horizon && days.length < count; offset += 1) {
    const day = addDays(before, -offset);
    if (weekdays.length === 0 || weekdays.includes(weekdayOf(day))) days.unshift(day);
  }
  return days;
}

/* ------------------------------------------------------------------ *
 * Attendance
 * ------------------------------------------------------------------ */

export type VendorSaid = 'coming' | 'not_coming';
export type CheckIn = 'present' | 'absent';

export interface AttendanceRecord {
  vendorId: string;
  day: string;
  vendorStatus: VendorSaid | null;
  vendorNote: string | null;
  checkIn: CheckIn | null;
}

export function readVendorSaid(value: unknown): VendorSaid | null {
  return value === 'coming' || value === 'not_coming' ? value : null;
}

export function readCheckIn(value: unknown): CheckIn | null {
  return value === 'present' || value === 'absent' ? value : null;
}

/**
 * Is the vendor expected on a day? What they said wins; otherwise the days
 * on their application decide.
 */
export function expectedOn(days: readonly string[], day: string, said: VendorSaid | null): boolean {
  if (said) return said === 'coming';
  return attendsOn(days, weekdayOf(day));
}

export type DayOutcome = 'present' | 'no_show' | 'called_off' | 'unchecked';

/** How one vendor's day ended up, for the log. A no-show is an absence nobody was told about. */
export function dayOutcome(record: Pick<AttendanceRecord, 'vendorStatus' | 'checkIn'>): DayOutcome {
  if (record.checkIn === 'present') return 'present';
  if (record.vendorStatus === 'not_coming') return 'called_off';
  if (record.checkIn === 'absent') return 'no_show';
  return 'unchecked';
}

export interface AttendanceTally {
  present: number;
  noShows: number;
  calledOff: number;
  /** Days of the no-shows, newest first. */
  noShowDays: string[];
}

/** Totals per vendor over a set of log rows. */
export function attendanceTally(records: readonly AttendanceRecord[]): Map<string, AttendanceTally> {
  const tallies = new Map<string, AttendanceTally>();
  for (const record of records) {
    const tally = tallies.get(record.vendorId) ?? { present: 0, noShows: 0, calledOff: 0, noShowDays: [] };
    const outcome = dayOutcome(record);
    if (outcome === 'present') tally.present += 1;
    else if (outcome === 'no_show') {
      tally.noShows += 1;
      tally.noShowDays.push(record.day);
    } else if (outcome === 'called_off') tally.calledOff += 1;
    tallies.set(record.vendorId, tally);
  }
  for (const tally of tallies.values()) tally.noShowDays.sort().reverse();
  return tallies;
}

/* ------------------------------------------------------------------ *
 * Search on the public stall map
 * ------------------------------------------------------------------ */

/** Does a vendor match what a shopper typed? Every word must appear in the name, the products or the stall label. */
export function vendorMatches(vendor: { name: string; products: readonly string[]; items: readonly string[] }, stallLabel: string, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const text = [vendor.name, stallLabel, ...vendor.products, ...vendor.items].join(' ').toLowerCase().replace(/_/g, ' ');
  return words.every((word) => text.includes(word));
}
