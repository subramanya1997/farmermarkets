import { approvedSeasonDates, type SeasonDecisions } from './seasonOffer.ts';
import { MAX_DAYS_AHEAD, addDays, offeringItemSchema, type OfferingItem } from './offeringRules.ts';

/** The only data from a line review that belongs on a posting screen. Null
 * means legacy weekdays. An empty list explicitly permits nothing. */
export interface OfferingSelection {
  dates: string[];
  products: string[];
}

export function offeringSelection(decisions: SeasonDecisions | null): OfferingSelection | null {
  if (!decisions) return null;
  return {
    dates: approvedSeasonDates(decisions) ?? [],
    products: Object.keys(decisions.products).filter((item) => decisions.products[item] === 'approved'),
  };
}

/** A product can have a longer name on an application than a weekly post.
 * Never truncate it into an ambiguous match. Use the same normalization as posting. */
export function postingChoices(selection: OfferingSelection, today: string): OfferingSelection {
  const last = addDays(today, MAX_DAYS_AHEAD);
  const products = selection.products.flatMap((name) => {
    const parsed = offeringItemSchema.safeParse({ name });
    return parsed.success ? [parsed.data.name] : [];
  });
  return { dates: selection.dates.filter((day) => day >= today && day <= last), products: [...new Set(products)] };
}

/** Recheck on read as a later review can remove a scheduled product or day.
 * An old post with mixed approvals stays hidden, including its free-text notes. */
export function approvedOffering(selection: OfferingSelection | null, post: { startsOn: string; endsOn: string; items: OfferingItem[] }) {
  if (!selection) return true;
  return (
    post.startsOn === post.endsOn &&
    selection.dates.includes(post.startsOn) &&
    post.items.length > 0 &&
    post.items.every(({ name }) => selection.products.includes(name))
  );
}
