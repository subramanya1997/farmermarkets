/**
 * The explorer pages, one rendered copy per place.
 *
 * `/` and `/markets` open on "markets near you". Which markets those are
 * depends on the reader, and a static page cannot know the reader, so the
 * explorer used to arrive empty and fill itself in once its JavaScript had
 * run. Now `src/proxy.ts`, which sees where each request roughly comes from,
 * serves the same address from a copy of the page rendered for that place
 * (`/near/<key>` and `/near/<key>/markets`). Each copy is built on its first
 * request and then served from the cache like any other page, and its HTML
 * already holds the first cards.
 *
 * The address bar never shows `/near/...`: the proxy rewrites, it does not
 * redirect, and it refuses those paths when a browser asks for them directly.
 *
 * No imports beyond the hint itself: the proxy loads this file.
 */

/** Pages that open on the explorer: the homepage and the first page of the index. */
export const EXPLORER_PATHS: ReadonlySet<string> = new Set(['/', '/markets']);

const VARIANT_ROOT = '/near';

/**
 * The copy with no cards in it, for a request that opens on a search
 * (`?search=`). The first screen does not answer a search, so the explorer
 * starts from its outline and works from the full list, as it always has.
 */
export const PENDING_PLACE = 'pending';

/** Where the copy of an explorer page for `place` is rendered. */
export function variantPath(pathname: string, place: string): string {
  return pathname === '/markets' ? `${VARIANT_ROOT}/${place}/markets` : `${VARIANT_ROOT}/${place}`;
}

/** True for the internal paths, which no visitor should be able to open by name. */
export function isVariantPath(pathname: string): boolean {
  return pathname === VARIANT_ROOT || pathname.startsWith(`${VARIANT_ROOT}/`);
}
