import type { ListingEdits } from './listingEdits.ts';
import { addDays, weekdayOf } from './offeringDays.ts';

export type PublicHours = Pick<ListingEdits, 'status' | 'season' | 'schedules' | 'exceptions'>;

export interface MarketDay {
  day: string;
  hours: { opens: string; closes: string }[];
}

/** A calendar date on the published listing, independent of vendor application seasons. */
export function nextListedDay(listing: PublicHours, today: string): MarketDay | null {
  const { status, season, schedules = [], exceptions = [] } = listing;
  if (!schedules.length && !exceptions.length) return null;
  for (let offset = 0; offset < 366; offset++) {
    const day = addDays(today, offset);
    if (status && status.value !== 'active' && (!status.effective_date || status.effective_date <= day)) return null;
    const changes = exceptions.filter((e) => e.start_date <= day && day <= (e.end_date ?? e.start_date));
    if (changes.some((e) => e.status === 'closed')) continue;
    const special = changes.find((e) => e.opens && e.closes);
    if (special?.opens && special.closes) return { day, hours: [{ opens: special.opens, closes: special.closes }] };
    if (season?.kind === 'annual_range') {
      const date = Number(day.slice(5, 7)) * 100 + Number(day.slice(8));
      const start = season.start.month * 100 + (season.start.day ?? 1);
      const end = season.end.month * 100 + (season.end.day ?? 31);
      if (start <= end ? date < start || date > end : date < start && date > end) continue;
    }
    const weekday = weekdayOf(day);
    const hours = schedules.filter((schedule) =>
      schedule.weekdays.some((code) => code === weekday) &&
      (!schedule.start_date || schedule.start_date <= day) &&
      (!schedule.end_date || schedule.end_date >= day),
    );
    if (hours.length) return { day, hours };
  }
  return null;
}

export interface DayTotals {
  expected: number;
  assigned: number;
  present: number;
}

/** Match the check-in list, including day-specific changes and vendors who called off. */
export function countMarketDay(
  day: string,
  roster: { id: string; days: readonly string[] }[],
  assigned: ReadonlySet<string>,
  attendance: { vendorId: string; vendorStatus: string | null; checkIn: string | null }[],
): DayTotals {
  const records = new Map(attendance.map((row) => [row.vendorId, row]));
  const totals = { expected: 0, assigned: 0, present: 0 };
  const counted = new Set<string>();
  const weekday = weekdayOf(day);
  for (const { id, days } of roster) {
    if (counted.has(id)) continue;
    const record = records.get(id);
    if (record?.vendorStatus === 'not_coming') continue;
    if (!assigned.has(id) && !record?.checkIn && record?.vendorStatus !== 'coming' && days.length && !days.includes(weekday)) continue;
    counted.add(id);
    totals.expected++;
    if (assigned.has(id)) totals.assigned++;
    if (record?.checkIn === 'present') totals.present++;
  }
  return totals;
}
