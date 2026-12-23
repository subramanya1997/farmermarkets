'use client';

import { useSyncExternalStore } from 'react';
import { Markets } from '@/components/Markets';
import { MarketsSkeleton } from '@/components/MarketsSkeleton';
import { EXPLORE_BOOTSTRAP_SCRIPT } from '@/lib/exploreBootstrap';

const subscribe = () => () => {};

/**
 * The interactive search / filter / map view.
 *
 * Nothing about the explorer itself is server-rendered: it reads the address
 * bar, a cookie and local storage, so the server sends its outline, which
 * holds the space, and the explorer takes over in the browser. `/markets`
 * still ships a small, fully crawlable HTML document. There is no
 * click-to-load gate in front of it: search and the map are the primary way
 * readers use the page.
 *
 * Its code is imported directly, not through `next/dynamic`, so the browser
 * fetches it with the page's other scripts instead of discovering it after
 * they have run. The inline script starts the first screen's request sooner
 * still (src/lib/exploreBootstrap.ts).
 */
export function MarketsExplorer() {
  const inBrowser = useSyncExternalStore(subscribe, () => true, () => false);
  return (
    <section className="w-full border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
      <script dangerouslySetInnerHTML={{ __html: EXPLORE_BOOTSTRAP_SCRIPT }} />
      {inBrowser ? <Markets /> : <MarketsSkeleton />}
    </section>
  );
}
