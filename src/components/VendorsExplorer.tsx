'use client';

import { useSyncExternalStore } from 'react';
import { Vendors } from '@/components/Vendors';
import { VendorsSkeleton } from '@/components/VendorsSkeleton';

const subscribe = () => () => {};

/**
 * The interactive vendor search / filter / map view, client-only like the
 * market explorer: /vendors still ships a small, crawlable document (heading,
 * state directory) and the explorer fetches its results in the browser.
 *
 * Its code arrives with the page's other scripts rather than in a second
 * round trip after them, and the server sends its outline, so the page holds
 * its shape while the vendors load.
 */
export function VendorsExplorer() {
  const inBrowser = useSyncExternalStore(subscribe, () => true, () => false);
  return (
    <section className="w-full border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
      {inBrowser ? <Vendors /> : <VendorsSkeleton />}
    </section>
  );
}
