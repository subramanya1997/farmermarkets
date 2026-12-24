'use client';

import { useEffect, useId, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import type { ProductCode } from '@/lib/seasonRules';
import Link from 'next/link';
import { List, LocateFixed, Loader2, Map as MapIcon, Search, Check } from 'lucide-react';
import type { MarketSearchHit } from '@/app/(app)/dashboard/actions';
import { findVendorMarkets } from '@/app/(app)/vendor/markets/discover';
import { approximate, type DiscoveryOrigin, type DiscoveryHit } from '@/lib/vendorDiscovery';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { MarketRadius } from './MarketRadius';
import { cn } from '@/lib/utils';
import { TextInput } from './fields';
import { formatDay, resultAction } from './bits';

const VendorMarketMap = dynamic(() => import('./VendorMarketMap').then(m => m.VendorMarketMap), {
  ssr: false, loading: () => <div className="grid h-72 place-items-center rounded-xl bg-muted text-sm" role="status">Opening map…</div>,
});

type Result = { key: string; hits: DiscoveryHit[]; failed?: boolean };
const inactive = { closed: 'Applications closed', paused: 'Applications paused', full: 'No dates available', soon: 'Opening soon', directory: 'Directory listing' };
const hint = 'text-sm text-zinc-600 dark:text-zinc-400';
const errorMessage = 'Location unavailable. Search by market name, city or ZIP instead.';

export function MarketPicker({
  appliedSlugs = [], pickedSlugs = [], onPick, label = 'Find a market', hideLabel = false,
  origin, categories, applications = [], drafts = [], compact = false, privateOnly = false,
}: {
  appliedSlugs?: string[];
  pickedSlugs?: string[];
  onPick?: (market: MarketSearchHit & { directoryOnly: boolean; hasForm: boolean }) => void;
  label?: string;
  hideLabel?: boolean;
  origin?: DiscoveryOrigin;
  categories?: ProductCode[];
  applications?: { slug: string; seasonId: string | null; status: string }[];
  drafts?: string[];
  compact?: boolean;
  privateOnly?: boolean;
}) {
  const id = useId();
  const [query, setQuery] = useState('');
  const [device, setDevice] = useState<DiscoveryOrigin>();
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Result>();
  const [radius, setRadius] = useState(25);
  const [filter, setFilter] = useState('all');
  const [map, setMap] = useState(false);
  const [selected, setSelected] = useState<string>();
  const forMe = filter === 'matched' && !!categories?.length;
  const onlyOpen = filter === 'open' || forMe;
  const initial = compact || onPick ? 3 : 5;
  const [limit, setLimit] = useState(initial);
  const attempt = useRef(0);
  const center = device ?? origin;
  const text = query.trim();
  const active = text ? text.length >= 2 : !!center;
  const lat = center?.lat, lon = center?.lon;
  const key = JSON.stringify([text, lat, lon, categories]);

  function locate() {
    const request = ++attempt.current;
    setError('');
    if (!navigator.geolocation) return setError(errorMessage);
    setLocating(true);
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (request !== attempt.current) return;
      setDevice({ ...approximate({ lat: coords.latitude, lon: coords.longitude }), label: 'your location' });
      setQuery('');
      setLimit(initial);
      setLocating(false);
    }, () => {
      if (request !== attempt.current) return;
      setLocating(false);
      setError(errorMessage);
    }, { maximumAge: 300000, timeout: 10000 });
  }

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const hits = await findVendorMarkets({ text, categories, center: lat != null && lon != null ? { lat, lon } : null });
        if (!cancelled) setResult({ key, hits });
      } catch {
        if (!cancelled) setResult({ key, hits: [], failed: true });
      }
    }, text ? 260 : 0);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [active, key, text, lat, lon, categories]);

  const current = active && result?.key === key ? result : null;
  const rows = (current?.hits ?? []).flatMap(market => {
    if (!text && (market.miles == null || market.miles > radius)) return [];
    const sent = applications.find(a => a.slug === market.slug && (market.status !== 'open' || a.seasonId === market.seasonId));
    const applied = !!sent || appliedSlugs.includes(market.slug);
    if (!text && (applied || pickedSlugs.includes(market.slug))) return [];
    const open = market.status === 'open' && !applied;
    if ((onlyOpen && !open) || (forMe && !market.match)) return [];
    const season = sent ? sent.seasonId : market.seasonId;
    const href = '/vendor/markets/apply?market=' + encodeURIComponent(market.slug) + (season ? '&season=' + season : '');
    const action = { href, label: applied ? 'Open' : season && drafts.includes(season) ? 'Resume' : 'Apply' };
    return [{ market, sent, applied, open, action }];
  });
  // On Home put relevant opportunities first. The full list preserves distance and search ordering.
  if (compact && !text) rows.sort((a, b) => Number(!!b.market.match) - Number(!!a.market.match));
  const mapped = rows.filter(row => row.market.pin);
  const showingMap = map && mapped.length > 0;
  const activeSelection = rows.some(row => row.market.slug === selected) ? selected : undefined;
  function revealMarket(slug: string) {
    const index = rows.findIndex(row => row.market.slug === slug);
    if (index < 0) return;
    setMap(false);
    setSelected(slug);
    setLimit(old => Math.max(old, index + 1));
    requestAnimationFrame(() => {
      const el = document.getElementById(id + '-' + slug);
      el?.focus({ preventScroll: true });
      el?.scrollIntoView({ block: 'center' });
    });
  }
  const loading = active && !current;
  const notice = error || (loading ? 'Finding markets…' : current?.failed ? 'Could not load markets. Try again in a moment.'
    : text.length === 1 ? 'Type at least two characters.'
    : current && !rows.length ? forMe ? 'No matching openings here. Try all markets or a wider area.'
      : onlyOpen ? 'No open applications found. Try all markets or another area.'
      : text ? 'No matches. Try a different city, ZIP or market name.' : 'No other markets found. Try a larger radius or search by name.'
    : '');
  return (
    <div className="@container space-y-3">
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'block font-medium'}>{label}</label>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex min-w-0 flex-1 basis-full items-center @min-[40rem]:basis-60">
          <Search aria-hidden className="absolute left-3 size-4 text-muted-foreground" />
          <TextInput id={id} type="search" value={query} autoComplete="off" placeholder="Market, city or ZIP"
            maxLength={100} className="pr-12 pl-9" enterKeyHint="search"
            onChange={e => {
              ++attempt.current;
              setLocating(false);
              setError('');
              setQuery(e.target.value);
              setSelected(undefined);
              setLimit(initial);
            }} />
          <Button aria-label="Use my location" title="Use my location" variant="ghost" size="icon"
            className="absolute right-0 text-muted-foreground" type="button" disabled={locating} onClick={locate}>
            {locating ? <Loader2 aria-hidden className="animate-spin" /> : <LocateFixed aria-hidden />}
          </Button>
        </div>
        {(active || center) && (
          <>
            {center && !text && <MarketRadius radius={radius} onChange={miles => {
              setRadius(miles);
              setLimit(initial);
              setSelected(undefined);
            }} />}
            <Select value={forMe ? 'matched' : onlyOpen ? 'open' : 'all'} onValueChange={value => {
              setFilter(value);
              setLimit(initial);
              setSelected(undefined);
            }}>
              <SelectTrigger aria-label="Application availability" className="min-w-0 flex-1 @min-[40rem]:max-w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper" align="start">
                <SelectItem value="all">All markets</SelectItem>
                <SelectItem value="open">Accepting vendors</SelectItem>
                {!!categories?.length && <SelectItem value="matched">For my products</SelectItem>}
              </SelectContent>
            </Select>
            <Button type="button" aria-label={showingMap ? 'Show market list' : 'Show market map'} title={showingMap ? 'Show market list' : 'Show market map'}
              disabled={mapped.length === 0}
              variant="outline" size="icon"
              onClick={() => { setMap(!showingMap); setError(''); setSelected(undefined); }}>
              {showingMap ? <List aria-hidden /> : <MapIcon aria-hidden />}
            </Button>
          </>
        )}
      </div>
      <p role="status" className={cn(hint, 'wrap-anywhere', !notice && !current && 'sr-only')}>
        {notice || (current && <>{rows.length} {rows.length === 1 ? 'market' : 'markets'}{center && !text ? ' near ' + center.label : ''}</>)}
      </p>
      {showingMap && (
        <div className="space-y-2">
          <VendorMarketMap onUnavailable={() => {
            setMap(false);
            setError('Map unavailable. Showing the list instead.');
          }} markets={mapped.map(row => row.market)} center={text ? undefined : center}
            selectedSlug={activeSelection} onSelect={revealMarket}
            application={onPick ? undefined : slug => rows.find(row => row.market.slug === slug && (row.open || row.applied))?.action} />
          {mapped.length < rows.length && <p className={hint}>Some markets only appear in the list.</p>}
        </div>
      )}
      {rows.length > 0 && <ul className={cn('divide-y border-y', showingMap && 'hidden')}>
        {rows.slice(0, limit).map(({ market, sent, applied, open, action }) => {
          const picked = pickedSlugs.includes(market.slug);
          const directory = market.status === 'directory';
          const canStart = open || (directory && !privateOnly);
          const view = '/markets/' + encodeURIComponent(market.slug);
          const status = applied ? sent?.status ?? 'Applied' : market.status === 'open'
            ? market.deadline ? 'Apply by ' + formatDay(market.deadline) : 'Open'
            : market.opensOn ? 'Opens ' + formatDay(market.opensOn) : inactive[market.status];
          const details = center && !text ? market.city : [market.city, market.state].filter(Boolean).join(', ');
          const style = resultAction(open && !picked);
          return (
            <li key={market.slug} id={id + '-' + market.slug} tabIndex={-1} className={cn(
              'flex items-center justify-between gap-3 py-4 focus-visible:outline-green-700',
              activeSelection === market.slug && '-mx-2 rounded-lg bg-green-50 px-2 dark:bg-green-950/50',
            )}>
              <div className="min-w-0 space-y-1 wrap-anywhere">
                <Link href={view} target="_blank" prefetch={false} className="font-semibold wrap-anywhere hover:underline">{market.name}</Link>
                <p className={hint}>{[market.miles != null && (market.miles < 0.1 ? '< 0.1 mi' : market.miles + ' mi'), details, market.weekdays].filter(Boolean).join(' · ')}</p>
                {(!open || market.deadline || onPick) && (
                  <p className={cn('text-sm', open ? 'font-medium text-green-800 dark:text-green-300' : hint)}>
                    <span className="inline-block first-letter:uppercase">{status}</span>{market.seasonName && ' · ' + market.seasonName}
                  </p>
                )}
                {open && market.fees && <p className={hint}>{market.fees}</p>}
                {open && market.match && <p className="flex items-center gap-1.5 text-sm font-medium text-green-800 dark:text-green-300">
                  <Check className="size-3.5 shrink-0" aria-hidden />{market.match}
                </p>}
                {open && market.categoryNote && <p className="text-sm text-amber-800 dark:text-amber-300">{market.categoryNote}</p>}
              </div>
              {onPick && (canStart || applied) ? (
                <button className={style} type="button" disabled={picked || applied} onClick={() => { onPick({ ...market, directoryOnly: directory, hasForm: !!market.seasonName }); setQuery(''); }}>
                  {applied ? 'Applied' : picked ? 'Added' : 'Add'}
                </button>
              ) : (
                <Link prefetch={false} className={style} href={applied || canStart ? action.href : view}>
                  {open && <span className="sr-only">{market.name}{market.seasonName && ' · ' + market.seasonName} · </span>}
                  {applied || open ? action.label : directory && canStart ? 'Options' : 'View'}
                </Link>
              )}
            </li>
          );
        })}
      </ul>}
      {!showingMap && rows.length > limit && <Button type="button" variant="outline" onClick={() => setLimit(limit + 10)}>Show more markets</Button>}
    </div>
  );
}
