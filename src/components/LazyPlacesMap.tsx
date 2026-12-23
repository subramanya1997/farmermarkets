'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import { preconnect } from 'react-dom';
import { preloadMapStyle } from '@/components/mapStyle';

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

/**
 * The map's code (about 270 KB compressed), its style and its tiles are
 * fetched once the map's box is within a screen of the viewport. A map at the
 * top of the page loads as the page opens; one further down, like "Where it
 * is" on a market page read on a phone, costs nothing until the reader
 * scrolls toward it.
 *
 * Once it is wanted, the tile connection opens and the style is fetched
 * while the code is still downloading, so the waits overlap.
 */
function LazyPlacesMap(props: React.ComponentProps<typeof PlacesMap>) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);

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

  if (!near) return <div ref={box} className={`${props.className ?? ''} ${PLACEHOLDER}`} />;
  preconnect('https://tiles.openfreemap.org', { crossOrigin: 'anonymous' });
  return <PlacesMap {...props} />;
}

export type { MapPlace } from '@/components/PlacesMap';
export { LazyPlacesMap };
