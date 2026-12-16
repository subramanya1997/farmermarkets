'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronRight, Loader2, MapPin, Search } from 'lucide-react';
import { searchMarketsAction, startOrganizerPreviewAction, type MarketSearchHit } from '@/app/(app)/dashboard/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { TEXT_LINK } from '@/components/organizer/auth/FormBits';

const DEBOUNCE_MS = 250;
const MIN_QUERY = 2;

interface SearchResult {
  /** The trimmed query these results answer. */
  query: string;
  hits: MarketSearchHit[];
  failed: boolean;
}

const ROW =
  'flex min-h-14 w-full items-center gap-3 px-2 py-3 text-left hover:bg-green-50 focus-visible:bg-green-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-green-700 dark:hover:bg-green-950/30 dark:focus-visible:bg-green-950/30';

interface ClaimSearchProps {
  initialQuery?: string;
  purpose?: 'claim' | 'preview';
  /** Runs a search. Defaults to the signed-in organizer search. */
  search?: (query: string) => Promise<MarketSearchHit[]>;
  /** Where a result's Claim link goes. Defaults to the dashboard claim form. */
  claimHref?: (slug: string) => string;
  /** Where "Ask us to list it" goes after a search, or null to leave it out. */
  notListedHref?: string | null;
  /** Called each time a search's results (or its failure) are on screen. */
  onResults?: (result: { count: number; failed: boolean; queryLength: number }) => void;
  /** Called when a result's Claim link is followed; `position` starts at 1. */
  onClaim?: (market: MarketSearchHit, position: number, resultCount: number) => void;
}

const dashboardClaimHref = (slug: string) => `/dashboard/claim?market=${encodeURIComponent(slug)}`;

/**
 * Find a market. Organizers use it to claim one: each result opens the claim
 * form. Admins also use it with `purpose="preview"` to see the organizer
 * dashboard for that market as if they had claimed it. The public operators
 * page passes its own `search` and `claimHref` so signed-out visitors can
 * find their market first and sign in on its claim page.
 */
export function ClaimSearch({
  initialQuery = '',
  purpose = 'claim',
  search = searchMarketsAction,
  claimHref = dashboardClaimHref,
  notListedHref = '/for-market-operators#list-a-market',
  onResults,
  onClaim,
}: ClaimSearchProps) {
  const inputId = useId();
  const statusId = useId();
  const [query, setQuery] = useState(initialQuery);
  const [result, setResult] = useState<SearchResult | null>(null);
  const [attempt, setAttempt] = useState(0);
  const latest = useRef(0);
  // Kept in a ref so a parent passing a fresh callback each render does not
  // restart the search.
  const onResultsRef = useRef(onResults);
  useEffect(() => {
    onResultsRef.current = onResults;
  });

  const text = query.trim();
  const active = text.length >= MIN_QUERY;

  useEffect(() => {
    const request = ++latest.current;
    if (!active) return;
    const timer = setTimeout(async () => {
      let next: SearchResult;
      try {
        next = { query: text, hits: await search(text), failed: false };
      } catch {
        next = { query: text, hits: [], failed: true };
      }
      if (request !== latest.current) return;
      setResult(next);
      onResultsRef.current?.({ count: next.hits.length, failed: next.failed, queryLength: text.length });
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text, active, search, attempt]);

  // Results only show for the query on screen, so a stale answer never flashes.
  const current = active && result?.query === text ? result : null;
  const searching = active && !current;
  const results = current?.hits ?? [];

  const status = searching
    ? 'Searching...'
    : current?.failed
      ? 'Search failed.'
      : current
        ? results.length === 0
          ? 'No matches. Try a city or ZIP.'
          : `${results.length} ${results.length === 1 ? 'market' : 'markets'} found`
        : '';

  return (
    <div className="flex flex-col gap-3">
      <Label htmlFor={inputId}>{purpose === 'preview' ? 'Search for any market' : 'Search for your market'}</Label>
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
        <Input
          id={inputId}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Market name, city or ZIP"
          autoComplete="off"
          enterKeyHint="search"
          aria-describedby={statusId}
          maxLength={100}
          className="h-11 pl-9 pr-9 sm:h-10"
        />
        {searching ? (
          <Loader2 aria-hidden="true" className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-zinc-400" />
        ) : null}
      </div>

      <p id={statusId} role="status" className="text-sm text-zinc-500 empty:sr-only dark:text-zinc-400">
        {status}
        {current?.failed ? (
          <button
            type="button"
            className={cn(TEXT_LINK, 'ml-2 min-h-11')}
            onClick={() => {
              setResult(null);
              setAttempt((value) => value + 1);
              document.getElementById(inputId)?.focus();
            }}
          >
            Try again
          </button>
        ) : null}
      </p>

      {results.length > 0 ? (
        // Hairlines, not a box: the search often sits inside a card already.
        <ul className="divide-y divide-zinc-200 border-y border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {results.map((market, index) => (
            <li key={market.slug}>
              {purpose === 'preview' ? (
                <form action={startOrganizerPreviewAction.bind(null, market.slug)}>
                  <Button type="submit" variant="ghost" className={cn(ROW, 'h-auto justify-start rounded-none font-normal whitespace-normal')}>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-zinc-900 dark:text-zinc-100">{market.name}</span>
                      {market.city || market.state ? (
                        <span className="mt-0.5 flex items-center gap-1 text-sm text-zinc-500 dark:text-zinc-400">
                          <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
                          {[market.city, market.state].filter(Boolean).join(', ')}
                        </span>
                      ) : null}
                    </span>
                    <span className="flex shrink-0 items-center gap-0.5 text-sm font-medium text-green-700 dark:text-green-400">
                      Preview
                      <ChevronRight aria-hidden="true" className="size-4" />
                    </span>
                  </Button>
                </form>
              ) : (
                <Link
                  href={claimHref(market.slug)}
                  onClick={() => onClaim?.(market, index + 1, results.length)}
                  className={ROW}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-zinc-900 dark:text-zinc-100">{market.name}</span>
                    {market.city || market.state ? (
                      <span className="mt-0.5 flex items-center gap-1 text-sm text-zinc-500 dark:text-zinc-400">
                        <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
                        {[market.city, market.state].filter(Boolean).join(', ')}
                      </span>
                    ) : null}
                  </span>
                  <span className="flex shrink-0 items-center gap-0.5 text-sm font-medium text-green-700 dark:text-green-400">
                    Claim
                    <ChevronRight aria-hidden="true" className="size-4" />
                  </span>
                </Link>
              )}
            </li>
          ))}
        </ul>
      ) : null}

      {purpose === 'claim' && notListedHref && current && !current.failed ? (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Not in the directory?{' '}
          <a href={notListedHref} className={TEXT_LINK}>
            Ask us to list it
          </a>
          .
        </p>
      ) : null}
    </div>
  );
}
