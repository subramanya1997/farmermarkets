import type { SeasonOffer } from '@/lib/seasonOffer';

export const MAX_DATES = 366;

/** Add one date or a weekly series. ISO dates are local market days, never timestamps. */
export function addMarketDates(
  existing: string[],
  first: string,
  through: string,
  startsOn: string | null,
  endsOn: string | null,
): string[] | string {
  const valid = (date: string) => {
    const value = new Date(date + 'T00:00:00Z');
    return Number.isFinite(value.getTime()) && value.toISOString().slice(0, 10) === date;
  };
  if (!valid(first)) return 'Choose the first date to add.';
  if (through && (!valid(through) || through < first)) return 'Repeat through the first date or later.';
  if ((startsOn && first < startsOn) || (endsOn && (through || first) > endsOn)) return 'Choose dates within the season.';
  const dates = new Set(existing);
  const cursor = new Date(first + 'T00:00:00Z');
  while (cursor.toISOString().slice(0, 10) <= (through || first)) {
    dates.add(cursor.toISOString().slice(0, 10));
    if (dates.size > MAX_DATES) return 'A season can have up to 366 market days.';
    cursor.setUTCDate(cursor.getUTCDate() + 7);
    if (cursor.getUTCFullYear() > 9999) break;
  }
  if (dates.size === existing.length) return 'Those dates are already included.';
  return [...dates].sort();
}

export function removeMarketDate(offer: SeasonOffer, date: string): SeasonOffer {
  return {
    ...offer,
    dates: offer.dates.filter((day) => day !== date),
    types: offer.types.map((type) => ({ ...type, soldOut: type.soldOut.filter((day) => day !== date) })),
  };
}

/** First eligible weekday within the saved bounds. Explicit one-off openings are added separately. */
export function firstMarketDay(start: string, end: string, weekday: string): string | null {
  const target = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].indexOf(weekday);
  if (target < 0) return null;
  const cursor = new Date(start + 'T00:00:00Z');
  if (!Number.isFinite(cursor.getTime())) return null;
  cursor.setUTCDate(cursor.getUTCDate() + ((target + 7 - cursor.getUTCDay()) % 7));
  const day = cursor.toISOString().slice(0, 10);
  return day <= end ? day : null;
}
