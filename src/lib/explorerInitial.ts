import 'server-only';
import { after } from 'next/server';
import { explorerRefresh, getExplorerRecords } from '@/app/api/markets/data';
import { firstScreen, type ExplorerInitial, type ExplorerPlace } from '@/lib/exploreFirstScreen';
import { PENDING_PLACE } from '@/lib/explorerVariant';
import { geoHintFromKey, placeFromHint } from '@/lib/geoHint';

/**
 * What an explorer page is rendered with (see `src/lib/explorerVariant.ts`).
 *
 * `ranked`: the first screen is in the HTML, for `location` or, with none,
 * the listings that tell a visitor the most. `pending`: the explorer's
 * outline only, and the browser takes it from there.
 */
export type ExplorerView = { kind: 'pending' } | { kind: 'ranked'; location: ExplorerPlace | null };

/** The page every reader gets when nothing is known about where they are. */
export const DEFAULT_EXPLORER_VIEW: ExplorerView = { kind: 'ranked', location: null };

/** The view a `/near/<place>` segment asks for, or null when it names nothing. */
export function explorerViewForPlace(place: string): ExplorerView | null {
  if (place === PENDING_PLACE) return { kind: 'pending' };
  const hint = geoHintFromKey(place);
  return hint ? { kind: 'ranked', location: placeFromHint(hint) } : null;
}

/**
 * The first screen to render into the page, or undefined to render the
 * outline instead: for a `pending` view, and whenever the list could not be
 * built in full. A page is kept for a day, and a list that is missing the
 * organizers' edits should not be; the browser asks again in that case.
 */
export async function explorerInitial(view: ExplorerView): Promise<ExplorerInitial | undefined> {
  if (view.kind === 'pending') return undefined;
  try {
    const { records, complete } = await getExplorerRecords();
    const refresh = explorerRefresh();
    if (refresh) after(() => refresh);
    if (!complete) return undefined;
    const { location } = view;
    return { location, screen: firstScreen(records, location ? { lat: location.lat, lon: location.lon } : null) };
  } catch (error) {
    console.error('Could not rank the explorer first screen for the page:', error);
    return undefined;
  }
}
