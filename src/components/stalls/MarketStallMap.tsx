'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { dayIn, localDay } from '@/lib/offeringDays';
import { stallSize, vendorMatches } from '@/lib/stallRules';
import type { PublicStallMap, PublicStallVendor } from '@/lib/stalls';
import { cn } from '@/lib/utils';
import { dayLabel, featureWords, longDay, plural, relativeDay } from './bits';
import type { StallTone } from './stallMapLayers';

/** MapLibre touches `window` on import, and only markets whose rows are on the map need it at all. */
const StallMapCanvas = dynamic(() => import('./StallMapCanvas'), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-[#f6f6f2] dark:bg-zinc-900" />,
});

const CHIP = 'inline-flex min-h-10 shrink-0 items-center rounded-full border px-3.5 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-green-700/40';

/**
 * "Who is here" on a market page: the stall map for the next market day,
 * with a search by product or vendor name. The page around it is static;
 * this fetches the live plan (assignments, vendors who called off) in the
 * browser, so it is always current without the page rendering per visit.
 *
 * A link with `?stall=<id>` (what a vendor shares) opens on that stall.
 */
export function MarketStallMap({ slug, marketName }: { slug: string; marketName: string }) {
  const [data, setData] = useState<PublicStallMap | null>(null);
  const [failed, setFailed] = useState(false);
  const [day, setDay] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<'map' | 'rows'>('rows');
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/markets/${encodeURIComponent(slug)}/stalls`)
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
      .then((body: { data: PublicStallMap | null }) => {
        if (cancelled || !body.data) return;
        const today = body.data.timezone ? dayIn(body.data.timezone) : localDay();
        setData(body.data);
        // The first market day that is not over at the market.
        setDay((body.data.days.find((item) => item.day >= today) ?? body.data.days[0])?.day ?? null);
        setView(body.data.onMap ? 'map' : 'rows');
        const shared = new URLSearchParams(window.location.search).get('stall');
        if (shared && body.data.rows.some((row) => row.stalls.some((stall) => stall.id === shared))) {
          setSelected(shared);
          requestAnimationFrame(() => sectionRef.current?.scrollIntoView({ block: 'start' }));
        }
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  const current = data?.days.find((item) => item.day === day) ?? null;

  const board = useMemo(() => {
    if (!data || !current) return null;
    const away = new Set(current.away);
    const stalls = data.rows.flatMap((row) => row.stalls.map((stall) => ({ ...stall, rowName: row.name })));
    const searching = query.trim().length > 0;
    const tones: Record<string, StallTone> = {};
    const matches = new Set<string>();
    const here: { vendor: PublicStallVendor; stallId: string | null; label: string | null }[] = [];
    for (const stall of stalls) {
      const slugAt = current.plan[stall.id];
      const vendor = slugAt ? data.vendors[slugAt] : undefined;
      if (!vendor) {
        tones[stall.id] = searching ? 'dim' : 'empty';
        continue;
      }
      const gone = away.has(vendor.slug);
      const match = !gone && vendorMatches(vendor, stall.label, query);
      if (match) matches.add(stall.id);
      tones[stall.id] = gone ? 'away' : searching && !match ? 'dim' : 'taken';
      if (!gone && match) here.push({ vendor, stallId: stall.id, label: stall.label });
    }
    for (const slugAt of current.unplaced) {
      const vendor = data.vendors[slugAt];
      if (vendor && vendorMatches(vendor, '', query)) here.push({ vendor, stallId: null, label: null });
    }
    if (selected && tones[selected]) tones[selected] = 'selected';
    return { stalls, tones, matches, here, away, searching };
  }, [data, current, query, selected]);

  if (failed || !data || !current || !board) {
    // Nothing to show yet (or ever): keep the page quiet rather than flash an empty box.
    return <section ref={sectionRef} id="stall-map" aria-hidden="true" />;
  }

  const today = data.timezone ? dayIn(data.timezone) : localDay();
  const selectedStall = selected ? board.stalls.find((stall) => stall.id === selected) : undefined;
  const selectedVendor = selectedStall && current.plan[selectedStall.id] ? data.vendors[current.plan[selectedStall.id]] : undefined;
  const selectedAway = selectedVendor ? board.away.has(selectedVendor.slug) : false;

  return (
    <section ref={sectionRef} id="stall-map" aria-labelledby="stall-map-heading" className="mt-8 scroll-mt-24 contain-inline-size sm:mt-10">
      <h2 id="stall-map-heading" className="text-lg font-semibold tracking-tight sm:text-xl">
        Stall map
      </h2>
      <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
        {marketName} · {longDay(current.day)}
      </p>

      {data.days.length > 1 ? (
        <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0" role="group" aria-label="Market day">
          {data.days.map((item) => (
            <button
              key={item.day}
              type="button"
              aria-pressed={item.day === current.day}
              onClick={() => setDay(item.day)}
              className={cn(
                CHIP,
                item.day === current.day
                  ? 'border-green-700 bg-green-700 text-white'
                  : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300',
              )}
            >
              {relativeDay(item.day, today)}
            </button>
          ))}
        </div>
      ) : null}

      <div className="mt-3 flex gap-2">
        <div className="relative min-w-0 flex-1">
          <label htmlFor="stall-search" className="sr-only">
            Search the stalls by product or vendor name
          </label>
          <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400" />
          <input
            id="stall-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search a product or vendor"
            className="h-11 w-full rounded-full border border-zinc-300 bg-white pr-10 pl-9 text-base text-zinc-900 outline-none focus-visible:ring-2 focus-visible:ring-green-700/40 sm:text-sm dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 [&::-webkit-search-cancel-button]:hidden"
          />
          {query ? (
            <button type="button" aria-label="Clear the search" onClick={() => setQuery('')} className="absolute top-1/2 right-1.5 flex size-8 -translate-y-1/2 items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">
              <X aria-hidden="true" className="size-4" />
            </button>
          ) : null}
        </div>
        {data.onMap ? (
          <div className="flex shrink-0 rounded-full border border-zinc-300 p-0.5 dark:border-zinc-700" role="group" aria-label="How to show the stalls">
            {(['map', 'rows'] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={view === option}
                onClick={() => setView(option)}
                className={cn(
                  'min-h-10 rounded-full px-3.5 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-green-700/40',
                  view === option ? 'bg-green-700 text-white' : 'text-zinc-600 dark:text-zinc-400',
                )}
              >
                {option === 'map' ? 'Map' : 'Rows'}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <p role="status" className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
        {board.searching
          ? board.here.length === 0
            ? 'No vendor matches that on this day.'
            : `${plural(board.here.length, 'vendor matches', 'vendors match')}.`
          : `${plural(board.here.length, 'vendor', 'vendors')} expected.`}
      </p>

      {view === 'map' && data.onMap ? (
        <div className="mt-3 h-80 overflow-hidden rounded-2xl border border-zinc-200 sm:h-96 dark:border-zinc-800">
          <StallMapCanvas rows={data.rows} tones={board.tones} focus={selected} onSelect={setSelected} />
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-3">
          {data.rows.map((row) => (
            <div key={row.id}>
              <h3 className="text-xs font-semibold tracking-wide text-zinc-500 uppercase dark:text-zinc-400">Row {row.name}</h3>
              <ul className="mt-1.5 grid grid-cols-[repeat(auto-fill,minmax(4.75rem,1fr))] gap-1.5">
                {row.stalls.map((stall) => {
                  const tone = board.tones[stall.id];
                  const vendor = current.plan[stall.id] ? data.vendors[current.plan[stall.id]] : undefined;
                  return (
                    <li key={stall.id}>
                      <button
                        type="button"
                        disabled={!vendor}
                        aria-pressed={selected === stall.id}
                        onClick={() => setSelected(selected === stall.id ? null : stall.id)}
                        className={cn(
                          'flex h-16 w-full flex-col items-start justify-between rounded-lg border p-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-green-700/40',
                          tone === 'taken' && 'border-green-700 bg-green-700 text-white',
                          tone === 'selected' && 'border-amber-600 bg-amber-400 text-amber-950',
                          tone === 'away' && 'border-zinc-300 bg-zinc-100 text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400',
                          tone === 'empty' && 'border-dashed border-zinc-300 text-zinc-400 dark:border-zinc-700 dark:text-zinc-500',
                          tone === 'dim' && 'border-zinc-200 text-zinc-300 opacity-60 dark:border-zinc-800 dark:text-zinc-600',
                        )}
                      >
                        <span className="text-xs font-bold tabular-nums">{stall.label}</span>
                        <span className={cn('line-clamp-2 w-full text-[11px] leading-tight break-words', tone === 'away' && 'line-through')}>{vendor ? vendor.name : ''}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}

      {selectedStall ? (
        <div aria-live="polite" className="mt-3 flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/30">
          <span className="inline-flex h-10 min-w-12 shrink-0 items-center justify-center rounded-md bg-amber-400 px-1.5 text-sm font-bold text-amber-950 tabular-nums">{selectedStall.label}</span>
          <div className="min-w-0 flex-1 text-sm">
            {selectedVendor ? (
              <>
                <p className="font-semibold text-zinc-900 dark:text-zinc-50">
                  <Link href={`/vendors/${selectedVendor.slug}`} className="underline underline-offset-2 hover:text-green-800 dark:hover:text-green-400">
                    {selectedVendor.name}
                  </Link>
                  {selectedAway ? <span className="font-normal text-zinc-600 dark:text-zinc-400"> is away on {dayLabel(current.day)}</span> : null}
                </p>
                <p className="text-zinc-700 dark:text-zinc-300">{[...selectedVendor.products, ...selectedVendor.items].slice(0, 8).join(', ')}</p>
              </>
            ) : (
              <p className="font-semibold text-zinc-900 dark:text-zinc-50">Open stall</p>
            )}
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-zinc-600 dark:text-zinc-400">
              Row {selectedStall.rowName}, {stallSize(selectedStall)}
              {selectedStall.features.length ? <span>{featureWords(selectedStall.features)}</span> : null}
            </p>
          </div>
          <button type="button" aria-label="Close" onClick={() => setSelected(null)} className="flex size-8 shrink-0 items-center justify-center rounded-full text-zinc-600 hover:bg-amber-100 dark:text-zinc-300 dark:hover:bg-amber-900/40">
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
      ) : null}

      {board.here.length > 0 ? (
        <ul className="mt-4 divide-y divide-zinc-200 rounded-xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {board.here.map(({ vendor, stallId, label }) => (
            <li key={vendor.slug} className="flex items-center gap-3 px-3 py-2.5">
              {label && stallId ? (
                <button
                  type="button"
                  aria-label={`Show stall ${label} on the map`}
                  onClick={() => {
                    setSelected(stallId);
                    sectionRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
                  }}
                  className="inline-flex h-9 min-w-11 shrink-0 items-center justify-center rounded-md bg-green-700 px-1.5 text-sm font-semibold text-white tabular-nums outline-none hover:bg-green-800 focus-visible:ring-2 focus-visible:ring-green-700/40"
                >
                  {label}
                </button>
              ) : (
                <span className="inline-flex h-9 min-w-11 shrink-0 items-center justify-center rounded-md border border-dashed border-zinc-300 px-1.5 text-[11px] text-zinc-500 dark:border-zinc-700">Here</span>
              )}
              <div className="min-w-0 flex-1">
                <Link href={`/vendors/${vendor.slug}`} className="block truncate text-sm font-medium text-zinc-900 hover:text-green-700 hover:underline dark:text-zinc-50 dark:hover:text-green-400">
                  {vendor.name}
                </Link>
                <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">{[...vendor.products, ...vendor.items].slice(0, 6).join(', ')}</p>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {current.away.length > 0 && !board.searching ? (
        <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
          Away on {dayLabel(current.day)}: {current.away.map((slugAt) => data.vendors[slugAt]?.name).filter(Boolean).join(', ')}.
        </p>
      ) : null}
    </section>
  );
}
