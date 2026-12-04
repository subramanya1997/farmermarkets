'use client';

import dynamic from 'next/dynamic';

/**
 * The interactive vendor search / filter / map view, client-only like the
 * market explorer: /vendors still ships a small, crawlable document (heading,
 * state directory) and the explorer fetches its results in the browser.
 */
const InteractiveVendors = dynamic(() => import('@/components/Vendors').then((module) => ({ default: module.Vendors })), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center py-16">
      <div className="h-10 w-10 animate-spin rounded-full border-b-2 border-green-600" />
    </div>
  ),
});

export function VendorsExplorer() {
  return (
    <section className="w-full border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
      <InteractiveVendors />
    </section>
  );
}
