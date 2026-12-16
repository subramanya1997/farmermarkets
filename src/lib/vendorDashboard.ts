import type { VendorApplicationView } from './vendors';
import type { VendorMarketDays } from './stalls';

type Application = Pick<VendorApplicationView, 'market' | 'season' | 'status' | 'past'>;

export function listedNow(application: Application) {
  return Boolean(application.market && !application.past && application.status === 'approved' && application.season?.status !== 'upcoming');
}

export function missingQuestions(application: Pick<VendorApplicationView, 'market' | 'past' | 'status' | 'answers'>) {
  if (!application.market || application.past || !['pending', 'waitlisted'].includes(application.status)) return 0;
  // The server normalizes unanswered questions to null. Both false and 0 are real answers.
  return application.answers.filter(({ question, value }) => question.required && value === null).length;
}

export function missingCategory(a: Pick<VendorApplicationView, 'market' | 'past' | 'status' | 'needsCategory'>) {
  return Boolean(a.market && !a.past && (a.status === 'pending' || a.status === 'waitlisted') && a.needsCategory);
}

export function applicationHref({ market, season }: Pick<Application, 'market' | 'season'>) {
  if (!market) return '/vendor/markets';
  const query = new URLSearchParams({ market: market.slug });
  if (season?.id) query.set('season', season.id);
  return `/vendor/markets/apply?${query}`;
}

/** Keep a declined date visible so it is possible to undo from Home. */
export function nextVisits(markets: VendorMarketDays[]) {
  return markets
    .flatMap((entry) => {
      const day = entry.days.find((day) => day.usual || day.said !== null || day.stall);
      return day ? [{ ...entry, days: [day] }] : [];
    })
    .sort((a, b) => a.days[0].day.localeCompare(b.days[0].day))
    .slice(0, 2);
}
