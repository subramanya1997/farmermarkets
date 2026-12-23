'use client';

import { useSyncExternalStore } from 'react';
import { Markets } from '@/components/Markets';
import { MarketsSkeleton } from '@/components/MarketsSkeleton';
import type { ExplorerInitial } from '@/lib/exploreFirstScreen';

const subscribe = () => () => {};

/**
 * The interactive search / filter / map view.
 *
 * With `initial`, the page arrived with a first screen and the explorer is
 * server-rendered with its cards: the reader sees markets as soon as the
 * HTML and the stylesheet are in, before any script. That is the page for a
 * reader whose place is not known.
 *
 * Without it (a reader whose place is known and whose own first screen is
 * on its way, a page that opens on a search, or a list that could not be
 * ranked just now) the explorer reads the address bar, a cookie and local
 * storage before it can show anything, so the server sends its outline,
 * which holds the space, and the explorer takes over in the browser.
 *
 * Its code is imported directly, not through `next/dynamic`, so the browser
 * fetches it with the page's other scripts instead of discovering it after
 * they have run.
 */
export function MarketsExplorer({ initial }: { initial?: ExplorerInitial }) {
  const inBrowser = useSyncExternalStore(subscribe, () => true, () => false);
  return (
    <section className="w-full border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
      {initial || inBrowser ? <Markets initial={initial} /> : <MarketsSkeleton />}
    </section>
  );
}
