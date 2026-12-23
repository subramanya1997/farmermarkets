'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { onConstrainedConnection } from '@/lib/connection';
import { geoHintFromCookieString, placeFromHint } from '@/lib/geoHint';

/** Where the directory lists a place under another name than the hint spells out. */
const LISTED_AS: Record<string, string> = { 'District of Columbia': 'Washington, D.C.' };

/** The page for the state or province the edge placed this reader in, when the list has one. */
function readerStateHref(hrefByState: Record<string, string> | undefined): string | undefined {
  if (!hrefByState) return undefined;
  const hint = geoHintFromCookieString(document.cookie);
  const state = hint ? placeFromHint(hint).state : undefined;
  return state ? hrefByState[state] ?? hrefByState[LISTED_AS[state] ?? ''] : undefined;
}

/**
 * Fetches one page when the element this sits in comes into view. Draws
 * nothing.
 *
 * For a list whose links wait to be reached for (`IntentLink`): the one page
 * a reader is likeliest to open is fetched as the list appears, and the code
 * it brings is the code every page of its kind runs, so the others open in
 * one round trip instead of two.
 *
 * `href` names the page. `hrefByState` leaves the choice to the browser: the
 * page of the reader's own state, which a page built for everyone cannot
 * know.
 */
export function PrefetchWhenSeen({ href, hrefByState }: { href?: string; hrefByState?: Record<string, string> }) {
  const router = useRouter();
  const spot = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    // The whole block it sits in, so it does not matter which part of a long
    // list a reader lands on.
    const node = spot.current?.parentElement;
    if (!node || typeof IntersectionObserver === 'undefined' || onConstrainedConnection()) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        const target = href ?? readerStateHref(hrefByState);
        if (target) router.prefetch(target);
      },
      { rootMargin: '200px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [href, hrefByState, router]);

  return <span ref={spot} hidden />;
}
