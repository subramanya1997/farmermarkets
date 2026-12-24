import type { SeasonDecisions, SeasonQuote } from './seasonOffer.ts';

export interface BookingEstimate {
  quantity: number;
  quote: SeasonQuote;
}

interface ReviewRow {
  id: string;
  vendor: { name: string };
  status: string;
  seasonLines?: SeasonDecisions | null;
  booking?: BookingEstimate | null;
  progress: { missingRequired: number; rejected: number };
}

/** Recompute estimates from submitted prices. One paid day never implies another. */
export function planSeason(rows: ReviewRow[], dates: string[], today: string) {
  const byDay = new Map(dates.map(date => [date, { date, vendors: 0, spaces: 0, requested: 0, estimate: 0 }]));
  const tasks: { id: string; vendor: string; reason: string }[] = [];
  let review = 0, membership = 0, booths = 0, approved = 0, unscheduled = 0;
  for (const row of rows) {
    const { seasonLines, booking } = row;
    if (!seasonLines || !booking) continue;
    const { quote, quantity } = booking;
    review += quote.reviewCents;
    if (row.status === 'denied') continue;
    const accepted = row.status === 'approved';
    if (accepted) {
      membership += quote.membershipCents;
      approved++;
    }
    let scheduled = false;
    const pending = Object.values(seasonLines.products).filter(v => v === 'pending').length;
    let remainingDates = 0;
    for (const [date, state] of Object.entries(seasonLines.dates)) {
      if (state === 'declined') continue;
      const day = byDay.get(date) ?? { date, vendors: 0, spaces: 0, requested: 0, estimate: 0 };
      byDay.set(date, day);
      if (state === 'pending') remainingDates++;
      if (accepted && state === 'approved') {
        scheduled = true;
        day.vendors++;
        day.spaces += quantity;
        const fee = quote.dailyCents - quote.discountCents;
        day.estimate += fee;
        booths += fee;
      } else {
        day.requested += quantity;
      }
    }
    if (accepted && !scheduled) unscheduled++;
    const issues = [
      row.status === 'pending' && 'Application awaiting review',
      remainingDates > 0 && (remainingDates === 1 ? '1 date pending' : remainingDates + ' dates pending'),
      pending > 0 && (pending === 1 ? '1 product pending' : pending + ' products pending'),
      accepted && !scheduled && 'No approved dates',
      accepted && !Object.values(seasonLines.products).includes('approved') && 'No approved products',
      (row.progress.missingRequired > 0 || row.progress.rejected > 0) && 'Check paperwork',
    ].filter(Boolean);
    if (issues.length) tasks.push({ id: row.id, vendor: row.vendor.name, reason: issues.join(' · ') });
  }
  const schedule = [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
  const next = schedule.find(day => day.date >= today);
  return { review, membership, booths, approved, unscheduled, schedule, next, tasks };
}
