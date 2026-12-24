'use client';

import type { ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

interface MarketItem {
  slug: string;
  name: string;
  waiting: number;
  card: ReactNode;
}

const ALL = '@all';
const WAITING = '@waiting';

/** Keep the selection when returning from a task, without fetching the cards again. */
export function MarketList({ markets }: { markets: MarketItem[] }) {
  const params = useSearchParams();
  const filter = params.get('market');
  const waiting = markets.filter((market) => market.waiting > 0);
  const selected = filter === WAITING && waiting.length > 0
    ? WAITING
    : markets.find((market) => market.slug === filter)?.slug ?? ALL;
  const allLabel = `All markets (${markets.length})`;
  const waitingLabel = `Markets with pending applications (${waiting.length})`;
  const visible = selected === WAITING ? waiting : markets.filter((market) => selected === ALL || market.slug === selected);

  function selectMarket(value: string) {
    const url = new URL(window.location.href);
    if (value === ALL) url.searchParams.delete('market');
    else url.searchParams.set('market', value);
    window.history.replaceState(null, '', url);
  }

  return (
    <>
      {markets.length > 1 && (
        <Select value={selected} onValueChange={selectMarket}>
          <SelectTrigger aria-label="Show markets" className="w-full max-w-full sm:max-w-md">
            <SelectValue>{selected === ALL ? allLabel : selected === WAITING ? waitingLabel : visible[0]?.name}</SelectValue>
          </SelectTrigger>
          <SelectContent position="popper" align="start" className="w-(--radix-select-trigger-width)">
            <SelectItem value={ALL}>{allLabel}</SelectItem>
            {waiting.length > 0 && <SelectItem value={WAITING}>{waitingLabel}</SelectItem>}
            {markets.map(({ name, slug, waiting }) => (
              <SelectItem key={slug} value={slug} className="break-words">
                {name}{waiting ? ' · ' + waiting + ' waiting' : ''}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      <ul className="space-y-4">
        {visible.map(({ slug, card }) => <li key={slug}>{card}</li>)}
      </ul>
    </>
  );
}
