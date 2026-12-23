import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server';
import { getSessionCookie } from 'better-auth/cookies';
import { runtimeRedirectTarget } from '@/lib/redirectCache';
import { GEO_HINT_COOKIE, encodeGeoHint, geoHintFromHeaders, geoHintKey, type GeoHint } from '@/lib/geoHint';
import { EXPLORER_PATHS, PENDING_PLACE, isVariantPath, variantPath } from '@/lib/explorerVariant';

/**
 * Organizer, vendor and admin areas: a visitor with no session cookie goes
 * straight to sign-in. `/vendor` is the signed-in area; public vendor pages
 * live under `/vendors/` and are not matched.
 */
const SIGNED_IN_AREAS = /^\/(dashboard|admin|vendor)(\/|$)/;

/**
 * URL normalization: lowercase paths, no trailing slash.
 *
 * Uppercase URL variants (e.g. `/MARKETS/durham-farmers-market-durham`) used to
 * serve a 200 alongside the canonical lowercase URL, which splits crawl budget
 * and link equity across duplicates. Redirect them permanently to lowercase.
 *
 * Trailing slashes get the same treatment. Next used to strip them on its own,
 * but `skipTrailingSlashRedirect` is on (the PostHog ingestion proxy needs its
 * slash-terminated API paths left alone), so `/markets/` -> `/markets` is done
 * here instead. Both fixes land in a single hop.
 *
 * Only the pathname is touched — query strings and hashes are untouched, and
 * the matcher below keeps `/_next`, `/api`, `/ingest` and any path with a file
 * extension (static assets) out of the way.
 */
/** A market page or its claim/apply page: `/markets/<slug>[/claim|/apply]`. */
const MARKET_PAGE = /^\/markets\/([a-z0-9-]{1,200})(\/(?:claim|apply))?$/;

/**
 * A readable hint for the header, which renders on static pages and never
 * looks up a session: "1" while a session cookie exists, so it can offer
 * "Dashboard" instead of "Log in". Says nothing about who; the dashboard
 * still checks the real session. Only written when it is out of step.
 */
const SIGNED_IN_HINT = 'fm_signed_in';

function withSignedInHint(request: NextRequest, response: NextResponse): NextResponse {
  const signedIn = Boolean(getSessionCookie(request));
  const hinted = request.cookies.get(SIGNED_IN_HINT)?.value === '1';
  if (signedIn && !hinted) {
    response.cookies.set(SIGNED_IN_HINT, '1', { path: '/', sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 60 * 60 * 24 * 30 });
  } else if (!signedIn && hinted) {
    response.cookies.delete(SIGNED_IN_HINT);
  }
  return response;
}

/**
 * Where the request roughly comes from, for "markets near you" (see
 * src/lib/geoHint.ts). The platform's own city-level guess, readable by the
 * page so it does not have to look the same thing up from the browser. Kept
 * for a day and rewritten only when the reader has moved.
 */
function withGeoHint(request: NextRequest, hint: GeoHint | null, response: NextResponse): NextResponse {
  if (!hint) return response;
  const value = encodeGeoHint(hint);
  if (request.cookies.get(GEO_HINT_COOKIE)?.value !== value) {
    response.cookies.set(GEO_HINT_COOKIE, value, { path: '/', sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 60 * 60 * 24 });
  }
  return response;
}

/**
 * The copy of an explorer page this request is served from, if not the page
 * itself (src/lib/explorerVariant.ts): the one rendered for the reader's
 * place, so the first markets arrive in the HTML, or the bare outline when
 * the page opens on a search. The address the reader sees does not change.
 */
function explorerVariant(request: NextRequest, hint: GeoHint | null): URL | null {
  const { pathname, searchParams } = request.nextUrl;
  if (!EXPLORER_PATHS.has(pathname)) return null;
  const place = searchParams.get('search') ? PENDING_PLACE : hint ? geoHintKey(hint) : null;
  if (!place) return null;
  // A plain URL, for the reason given at the redirect below.
  const url = new URL(request.url);
  url.pathname = variantPath(pathname, place);
  return url;
}

export async function proxy(request: NextRequest, event: NextFetchEvent) {
  const { pathname } = request.nextUrl;
  const normalized = pathname.toLowerCase().replace(/(?!^)\/+$/, '');

  // The per-place copies of the explorer pages are reached through the
  // rewrite below and by no other door.
  if (isVariantPath(normalized)) return new NextResponse(null, { status: 404 });

  // Duplicates the listing bot merged into another page (market_redirects)
  // answer with a 301, like the build-time merges in next.config.ts.
  const market = MARKET_PAGE.exec(normalized);
  if (market) {
    const target = await runtimeRedirectTarget(market[1], (promise) => event.waitUntil(promise));
    if (target && target !== market[1]) {
      const url = new URL(request.url);
      url.pathname = `/markets/${target}${market[2] ?? ''}`;
      return NextResponse.redirect(url, 301);
    }
  }

  if (pathname === normalized) {
    // Only a cheap cookie-presence check. Pages and server actions verify
    // the session (and admin rights) themselves; this just saves a render.
    if (SIGNED_IN_AREAS.test(pathname) && !getSessionCookie(request)) {
      const signIn = new URL('/sign-in', request.url);
      signIn.searchParams.set('next', `${pathname}${request.nextUrl.search}`);
      return NextResponse.redirect(signIn, 307);
    }
    const hint = geoHintFromHeaders(request.headers);
    const variant = explorerVariant(request, hint);
    const response = variant ? NextResponse.rewrite(variant) : NextResponse.next();
    return withGeoHint(request, hint, withSignedInHint(request, response));
  }

  // A plain URL, not `nextUrl.clone()`: NextURL remembers that the request
  // had a trailing slash and would put it straight back.
  const url = new URL(request.url);
  url.pathname = normalized;
  // 308 = permanent + method preserving (Next's own permanentRedirect status).
  return NextResponse.redirect(url, 308);
}

export const config = {
  // The second entry is for the per-place copies: asked for by name with a
  // suffix (`/near/<key>.rsc`), they would slip past the first, which leaves
  // anything that looks like a file alone, and each made-up key would be
  // rendered and kept.
  matcher: ['/((?!_next/|api/|ingest/|.*\\.[^/]+$).*)', '/near/:path*'],
};
