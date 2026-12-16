'use client';

import type { ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';

interface MarketItem {
  slug: string;
  name: string;
  waiting: number;
  card: ReactNode;
}

const WAITING = '@waiting';

/** Keep the selection when returning from a task, without fetching the cards again. */
export function MarketList({ markets }: { markets: MarketItem[] }) {
  const params = useSearchParams();
  const filter = params.get('market');
  const waiting = markets.filter((market) => market.waiting > 0);
  const selected = filter === WAITING && waiting.length > 0
    ? WAITING
    : markets.find((market) => market.slug === filter)?.slug ?? '';
  const visible = selected === WAITING ? waiting : markets.filter((market) => !selected || market.slug === selected);

  return (
    <>
      {markets.length > 1 ? (
        <select
          aria-label="Show markets"
          className="h-11 w-full max-w-full truncate rounded-lg border bg-white px-3 text-base sm:max-w-md sm:text-sm dark:bg-zinc-900"
          value={selected}
          onChange={(event) => {
            const url = new URL(window.location.href);
            if (event.target.value) url.searchParams.set('market', event.target.value);
            else url.searchParams.delete('market');
            window.history.replaceState(null, '', url);
          }}
        >
          <option value="">All markets ({markets.length})</option>
          {waiting.length ? <option value={WAITING}>With applications waiting ({waiting.length})</option> : null}
          {markets.map(({ name, slug, waiting }) => (
            <option key={slug} value={slug}>{name}{waiting ? ' · ' + waiting + ' waiting' : ''}</option>
          ))}
        </select>
      ) : null}
      <ul className="space-y-4">
        {visible.map(({ slug, card }) => <li key={slug}>{card}</li>)}
      </ul>
    </>
  );
}
