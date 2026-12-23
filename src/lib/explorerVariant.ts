/**
 * How the explorer pages (`/` and `/markets`) are served.
 *
 * Both open on "markets near you", and which markets those are depends on
 * the reader. Two copies of each page are built with the site, and
 * `src/proxy.ts`, which sees where each request roughly comes from, picks
 * one:
 *
 * - The outline (`/near/pending`), with no cards in it, for a browser whose
 *   reader's place is known. The proxy leaves the place in a cookie and has
 *   the browser fetch that reader's own first screen while the page is still
 *   arriving (`firstScreenUrl`); the explorer shows it as soon as it runs.
 *   Also for a request that opens on a search (`?search=`).
 * - The page itself, whose HTML holds the listings that tell any visitor the
 *   most, when nothing is known about where the reader is, and for a crawler
 *   or any other client that will not run the explorer. Those cards are then
 *   the answer, not a stand-in: showing them to a reader whose place is
 *   known would fetch one set of photos only to replace it with another.
 *
 * The address bar never shows `/near/...`: the proxy rewrites, it does not
 * redirect, and it refuses those paths when a browser asks for them directly.
 *
 * The same route can render a copy for one place (`/near/<key>`) with that
 * place's cards in the HTML. Production served `/` that way for a few hours
 * in December 2026 and it is switched off (`dynamicParams` on the route). A
 * copy is rendered when its first reader arrives and is lost at the next
 * deploy, so on a site with a few visitors per place most of them were that
 * first reader, and a function starting cold took two to seven seconds to
 * answer with nothing on screen meanwhile. The page a reader opens must
 * never wait on a function; what is personal to them arrives beside it.
 *
 * No imports: the proxy loads this file.
 */

/** Pages that open on the explorer: the homepage and the first page of the index. */
export const EXPLORER_PATHS: ReadonlySet<string> = new Set(['/', '/markets']);

const VARIANT_ROOT = '/near';

/**
 * The copy with no cards in it: the explorer starts from its outline and
 * fills it in the browser, with the reader's own first screen or with the
 * answer to the search the page opened on.
 */
export const PENDING_PLACE = 'pending';

/**
 * `/api/explore` for a location; the bare path without one. The proxy and
 * the explorer must build it the same way, or the browser fetches the first
 * screen twice.
 */
export function firstScreenUrl(location: { lat: number; lon: number } | null): string {
  return location ? `/api/explore?lat=${location.lat}&lon=${location.lon}` : '/api/explore';
}

/** Where the copy of an explorer page for `place` is rendered. */
export function variantPath(pathname: string, place: string): string {
  return pathname === '/markets' ? `${VARIANT_ROOT}/${place}/markets` : `${VARIANT_ROOT}/${place}`;
}

/** True for the internal paths, which no visitor should be able to open by name. */
export function isVariantPath(pathname: string): boolean {
  return pathname === VARIANT_ROOT || pathname.startsWith(`${VARIANT_ROOT}/`);
}
