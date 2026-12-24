'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { CheckedInVendor } from '@/lib/stallRules';

/** A live check-in list beside the regular roster. Keep the market page static. */
export function HereToday({ slug }: { slug: string }) {
  const [vendors, setVendors] = useState<CheckedInVendor[] | null>(null);
  useEffect(() => {
    let request: AbortController | undefined;
    async function refresh() {
      request?.abort();
      if (document.hidden) return;
      const current = new AbortController();
      request = current;
      try {
        const response = await fetch(`/api/markets/${encodeURIComponent(slug)}/today`, { cache: 'no-store', signal: current.signal });
        const result = response.ok ? await response.json() : null;
        if (!current.signal.aborted) setVendors(result?.vendors ?? null);
      } catch {
        if (!current.signal.aborted) setVendors(null);
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      request?.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [slug]);

  if (!vendors?.length) return null;
  return (
    <section id="here-today" aria-labelledby="here-title" className="mt-6 rounded-xl border border-green-200 bg-green-50 p-4 dark:border-green-900 dark:bg-green-950/50">
      <h2 id="here-title" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
        <span className="size-2 rounded-full bg-green-600" aria-hidden="true" />
        Here today · {vendors.length}
      </h2>
      <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-300">Checked in by the market team.</p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {vendors.map(vendor => (
          <li key={vendor.slug} className="min-w-0">
            <Link href={`/vendors/${encodeURIComponent(vendor.slug)}`} prefetch={false}
              className="flex min-h-11 items-center rounded-lg border border-green-200 bg-white px-3 py-2 text-sm font-medium wrap-anywhere text-green-900 hover:underline dark:border-green-900 dark:bg-zinc-900 dark:text-green-200">
              {vendor.name}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
