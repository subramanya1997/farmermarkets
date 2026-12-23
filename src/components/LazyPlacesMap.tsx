'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import { preconnect } from 'react-dom';
import { preloadMapStyle } from '@/components/mapStyle';
import { Button } from '@/components/ui/button';
import type { MapPlace } from '@/components/PlacesMap';
import { readStateMapPoints } from '@/lib/stateMapPoints';

const PLACEHOLDER =
  'animate-pulse rounded-2xl border border-zinc-200 bg-[#f6f6f2] dark:border-zinc-800 dark:bg-zinc-900';

/**
 * `PlacesMap` behind a client-only import.
 *
 * MapLibre touches `window` at import time, so it cannot be server-rendered,
 * and keeping it out of the page's own chunk means the list a reader came for
 * is interactive before the map's code has even been requested. The
 * placeholder holds the map's box so nothing shifts when it arrives.
 */
const PlacesMap = dynamic(() => import('@/components/PlacesMap'), {
  ssr: false,
  loading: () => <div className={`h-full w-full ${PLACEHOLDER}`} />,
});

type PlacesMapProps = React.ComponentProps<typeof PlacesMap>;

/**
 * The places are either handed over with the page, or named by an address the
 * map reads them from once it is about to be seen. The second is for a map
 * with hundreds of dots that most readers on a phone never scroll to.
 */
type LazyPlacesMapProps = Omit<PlacesMapProps, 'places'> &
  ({ places: MapPlace[]; placesUrl?: undefined } | { places?: undefined; placesUrl: string });

/** Fetched place lists, so a map shown again (a second visit to a page) does not ask twice. */
const fetchedPlaces = new Map<string, Promise<MapPlace[]>>();

function fetchPlaces(url: string): Promise<MapPlace[]> {
  const kept = fetchedPlaces.get(url);
  if (kept) return kept;
  const request = fetch(url)
    .then((response) => (response.ok ? response.json() : Promise.reject(new Error(`Map places answered ${response.status}`))))
    .then((body) => readStateMapPoints(body) ?? Promise.reject(new Error('Map places were not a list')));
  fetchedPlaces.set(url, request);
  // A failed read is not kept: the next try asks again.
  request.catch(() => {
    if (fetchedPlaces.get(url) === request) fetchedPlaces.delete(url);
  });
  return request;
}

/**
 * The map's code (about 270 KB compressed), its style and its tiles are
 * fetched once the map's box is within a screen of the viewport. A map at the
 * top of the page loads as the page opens; one further down, like "Where it
 * is" on a market page read on a phone, costs nothing until the reader
 * scrolls toward it.
 *
 * Once it is wanted, the tile connection opens and the style (and the places,
 * when they are fetched) are requested while the code is still downloading,
 * so the waits overlap.
 */
function LazyPlacesMap({ places, placesUrl, ...props }: LazyPlacesMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [fetched, setFetched] = useState<{ url: string; places: MapPlace[] } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const node = box.current;
    if (!node || typeof IntersectionObserver === 'undefined') return setNear(true);
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setNear(true);
        observer.disconnect();
      },
      { rootMargin: '100% 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (near) preloadMapStyle();
  }, [near]);

  useEffect(() => {
    if (!near || !placesUrl) return;
    let current = true;
    // The map's own code, asked for alongside its places rather than after them.
    void import('@/components/PlacesMap');
    fetchPlaces(placesUrl).then(
      (list) => {
        if (current) setFetched({ url: placesUrl, places: list });
      },
      () => {
        if (current) setFailed(placesUrl);
      }
    );
    return () => {
      current = false;
    };
  }, [near, placesUrl, attempt]);

  const shown = places ?? (fetched?.url === placesUrl ? fetched.places : null);

  if (near && !shown && placesUrl && failed === placesUrl) {
    return (
      <div
        className={`${props.className ?? ''} flex flex-col items-center justify-center gap-3 rounded-2xl border border-zinc-200 bg-[#f6f6f2] p-6 text-center dark:border-zinc-800 dark:bg-zinc-900`}
      >
        <p className="text-sm text-zinc-600 dark:text-zinc-400">The map could not be loaded.</p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setFailed(null);
            setAttempt((count) => count + 1);
          }}
        >
          Try again
        </Button>
      </div>
    );
  }
  if (!near || !shown) return <div ref={box} className={`${props.className ?? ''} ${PLACEHOLDER}`} />;
  preconnect('https://tiles.openfreemap.org', { crossOrigin: 'anonymous' });
  return <PlacesMap {...props} places={shown} />;
}

export type { MapPlace } from '@/components/PlacesMap';
export { LazyPlacesMap };
