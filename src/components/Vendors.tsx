'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpDown, Grid, Map as MapIcon, MapPin, Search, Sprout, Store, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { productCodeIcon } from '@/components/ProductIcon';
import { PRODUCT_LABELS } from '@/components/organizer/editor/labels';
import { VendorCard } from '@/components/VendorCard';
import { preloadMapStyle } from '@/components/mapStyle';
import type { VendorMapView } from '@/components/VendorMap';
import { useGeolocation } from '@/hooks/useGeolocation';
import { trackEvent } from '@/lib/analytics';
import { DIRECTORY_PRODUCT_CODES } from '@/lib/directoryVendorRules';
import type { VendorPoint, VendorSearchHit, VendorSearchResult, VendorSort } from '@/lib/directoryVendors';
import { SITE_FRAME } from '@/lib/ui';
import { cn } from '@/lib/utils';

const PAGE_SIZE = 36;
const NEAR_RADIUS_MILES = 50;
const MAP_LIST_SIZE = 20;
const labels = PRODUCT_LABELS as Record<string, string | undefined>;
const CODES = DIRECTORY_PRODUCT_CODES.filter((code) => labels[code]);

const VendorsMap = dynamic(() => import('@/components/VendorMap'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center">
      <div className="h-12 w-12 animate-spin rounded-full border-b-2 border-green-600" />
    </div>
  ),
});

/** Every located vendor, loaded once per visit and shared by later map opens. */
let allPoints: Promise<VendorPoint[]> | null = null;
function loadAllPoints(onPart: (points: VendorPoint[]) => void): Promise<VendorPoint[]> {
  allPoints ??= (async () => {
    const out: VendorPoint[] = [];
    for (let part = 0; part < 20; part += 1) {
      const res = await fetch(`/api/vendors/points?part=${part}`);
      if (!res.ok) throw new Error(`points ${res.status}`);
      const data = (await res.json()) as { points: VendorPoint[]; more: boolean };
      out.push(...data.points);
      onPart([...out]);
      if (!data.more) break;
    }
    return out;
  })().catch((error) => {
    allPoints = null;
    throw error;
  });
  return allPoints;
}

/** Two decimals is about a kilometre: plenty for "near you", and nearby readers share a cached answer. */
const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The vendor explorer, built like the market one: a search box, a row of
 * filter chips, results nearest first, and a grid/map toggle. Results come
 * from /api/vendors/search a page at a time and keep loading as the reader
 * scrolls; the map shows every vendor as clustered dots.
 */
export function Vendors() {
  const [view, setView] = useState<'grid' | 'map'>('grid');
  const [searchTerm, setSearchTerm] = useState(() =>
    typeof window === 'undefined' ? '' : (new URLSearchParams(window.location.search).get('search') ?? ''),
  );
  const [query, setQuery] = useState(searchTerm.trim());
  const [codes, setCodes] = useState<Set<string>>(new Set());
  const [organic, setOrganic] = useState(false);
  const [sort, setSort] = useState<VendorSort>('recommended');
  const { location, loading: locationLoading } = useGeolocation();

  // Type, pause, search.
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(searchTerm.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    if (view === 'map') preloadMapStyle();
  }, [view]);

  /** The filters as query-string parts, shared by the list, the map list and the map dots. */
  const filterQuery = useMemo(() => {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (codes.size) params.set('codes', [...codes].sort().join(','));
    if (organic) params.set('organic', '1');
    return params.toString();
  }, [query, codes, organic]);
  const filtered = filterQuery !== '';

  /* ------------------------------ the list ------------------------------ */

  const [items, setItems] = useState<VendorSearchHit[]>([]);
  const [total, setTotal] = useState(0);
  const [near, setNear] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [ended, setEnded] = useState(false);
  const requestRef = useRef(0);

  const listQuery = useMemo(() => {
    const params = new URLSearchParams(filterQuery);
    if (location) {
      params.set('lat', String(round2(location.lat)));
      params.set('lon', String(round2(location.lon)));
    }
    if (sort !== 'recommended') params.set('sort', sort);
    params.set('limit', String(PAGE_SIZE));
    return params.toString();
  }, [filterQuery, location, sort]);

  const loadPage = useCallback(
    async (offset: number) => {
      const request = ++requestRef.current;
      setLoading(true);
      setFailed(false);
      try {
        const res = await fetch(`/api/vendors/search?${listQuery}&offset=${offset}`);
        if (!res.ok) throw new Error(`search ${res.status}`);
        const data = (await res.json()) as VendorSearchResult;
        if (request !== requestRef.current) return;
        // Pages can overlap when a listing changes rank between requests: keep each vendor once.
        setItems((current) => {
          if (offset === 0) return data.vendors;
          const seen = new Set(current.map((vendor) => vendor.slug));
          return [...current, ...data.vendors.filter((vendor) => !seen.has(vendor.slug))];
        });
        setTotal(data.total);
        setNear(data.near);
        setEnded(data.vendors.length === 0);
      } catch {
        if (request === requestRef.current) setFailed(true);
      } finally {
        if (request === requestRef.current) setLoading(false);
      }
    },
    [listQuery],
  );

  // A new search starts from the top. Wait for the location lookup so the
  // first answer is already "near you" and the list does not reorder itself.
  useEffect(() => {
    if (locationLoading) return;
    const timer = window.setTimeout(() => void loadPage(0), 0);
    return () => window.clearTimeout(timer);
  }, [loadPage, locationLoading]);

  const hasMore = !ended && items.length < total && items.length < 20_000;
  const sentinelRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef({ loading, hasMore, count: items.length, loadPage });
  useEffect(() => {
    stateRef.current = { loading, hasMore, count: items.length, loadPage };
  });
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || view !== 'grid') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const s = stateRef.current;
        if (entries.some((entry) => entry.isIntersecting) && s.hasMore && !s.loading) void s.loadPage(s.count);
      },
      { rootMargin: '600px 0px' },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [view]);

  // One analytics event per settled search.
  const lastTracked = useRef('');
  useEffect(() => {
    if (loading || !filtered) return;
    const key = `${filterQuery}|${total}`;
    if (lastTracked.current === key) return;
    lastTracked.current = key;
    trackEvent('Vendor Search', { query: query.slice(0, 80), filters: [...codes].join(','), organic, result_count: total, zero_results: total === 0 });
  }, [loading, filtered, filterQuery, total, query, codes, organic]);

  /* ------------------------------- the map ------------------------------- */

  const [points, setPoints] = useState<VendorPoint[]>([]);
  useEffect(() => {
    if (view !== 'map') return;
    let cancelled = false;
    const show = (next: VendorPoint[]) => {
      if (!cancelled) setPoints(next);
    };
    if (filtered) {
      fetch(`/api/vendors/points?${filterQuery}`)
        .then((res) => (res.ok ? res.json() : { points: [] }))
        .then((data: { points: VendorPoint[] }) => show(data.points))
        .catch(() => show([]));
    } else {
      loadAllPoints(show)
        .then(show)
        .catch(() => show([]));
    }
    return () => {
      cancelled = true;
    };
  }, [view, filtered, filterQuery]);

  const [mapItems, setMapItems] = useState<VendorSearchHit[]>([]);
  const [mapTotal, setMapTotal] = useState(0);
  const mapRequest = useRef(0);
  const mapTimer = useRef<number | undefined>(undefined);
  const filterRef = useRef(filterQuery);
  const lastView = useRef<VendorMapView | null>(null);

  const listMapView = useCallback((mapView: VendorMapView) => {
    lastView.current = mapView;
    window.clearTimeout(mapTimer.current);
    mapTimer.current = window.setTimeout(async () => {
      const request = ++mapRequest.current;
      const params = new URLSearchParams(filterRef.current);
      params.set('bbox', mapView.bbox.map((n) => n.toFixed(3)).join(','));
      params.set('lat', mapView.center.lat.toFixed(3));
      params.set('lon', mapView.center.lon.toFixed(3));
      params.set('sort', 'distance');
      params.set('limit', String(MAP_LIST_SIZE));
      try {
        const res = await fetch(`/api/vendors/search?${params.toString()}`);
        if (!res.ok) return;
        const data = (await res.json()) as VendorSearchResult;
        if (request !== mapRequest.current) return;
        // Distances here are from the map's centre, not the reader: leave them off the cards.
        setMapItems(data.vendors.map((vendor) => ({ ...vendor, distanceKm: null })));
        setMapTotal(data.total);
      } catch {
        // The map itself still works; the side list just keeps what it had.
      }
    }, 250);
  }, []);
  useEffect(() => {
    filterRef.current = filterQuery;
    if (view === 'map' && lastView.current) listMapView(lastView.current);
  }, [filterQuery, view, listMapView]);

  const mapCenter = useMemo<[number, number] | undefined>(() => (location ? [location.lat, location.lon] : undefined), [location]);

  /* ------------------------------ controls ------------------------------ */

  const toggleCode = (code: string) => {
    setCodes((current) => {
      const next = new Set(current);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
    trackEvent('Vendor Filter Changed', { filter: code });
  };
  const clearFilters = () => {
    setCodes(new Set());
    setOrganic(false);
  };
  const toggleView = () => {
    const next = view === 'grid' ? 'map' : 'grid';
    setView(next);
    trackEvent('Vendor View Changed', { view: next, result_count: total });
  };

  const place = location ? [location.city, location.state].filter(Boolean).join(', ') : '';
  const chip = (on: boolean) =>
    cn(
      'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors',
      on
        ? 'border-green-700 bg-green-700 text-white dark:border-green-500 dark:bg-green-500 dark:text-zinc-950'
        : 'border-zinc-300 bg-white text-zinc-700 hover:border-green-600 hover:text-green-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
    );

  return (
    <div className="min-h-[60vh]">
      <section className="sticky top-16 z-10 w-full border-b border-zinc-200 bg-white py-3 dark:border-zinc-800 dark:bg-zinc-900">
        <div className={cn(SITE_FRAME, 'flex flex-col gap-2.5')}>
          <div className="flex flex-row items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                <Search className="h-4 w-4 text-gray-400" />
              </div>
              <Input
                type="text"
                placeholder="Search vendors by name, town or product..."
                aria-label="Search vendors"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                className="w-full rounded-full border border-zinc-300 bg-white py-2 pr-4 pl-10 focus:border-transparent focus:ring-2 focus:ring-green-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-800"
              />
            </div>
            <Select
              value={sort}
              onValueChange={(value) => {
                setSort(value as VendorSort);
                trackEvent('Vendor Sort Changed', { sort: value });
              }}
            >
              <SelectTrigger
                aria-label="Sort vendors"
                className="h-10 w-auto shrink-0 rounded-full border-zinc-300 bg-white pl-3 data-[size=default]:h-10 lg:w-44 dark:border-zinc-700 dark:bg-zinc-800"
              >
                <ArrowUpDown className="h-4 w-4 shrink-0 text-zinc-400" />
                <span className="hidden flex-1 truncate text-left lg:block">
                  <SelectValue />
                </span>
              </SelectTrigger>
              <SelectContent position="popper">
                <SelectItem value="recommended">{query ? 'Best match' : 'Recommended'}</SelectItem>
                {location && <SelectItem value="distance">Nearest</SelectItem>}
                <SelectItem value="name">Name A-Z</SelectItem>
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              aria-label={view === 'grid' ? 'Map view' : 'Grid view'}
              className="h-10 shrink-0 rounded-full border-zinc-300 bg-white px-3 text-sm font-normal whitespace-nowrap lg:px-4 dark:border-zinc-700 dark:bg-zinc-800"
              onClick={toggleView}
            >
              {view === 'grid' ? <MapIcon className="h-4 w-4 lg:mr-2" /> : <Grid className="h-4 w-4 lg:mr-2" />}
              <span className="hidden lg:inline">{view === 'grid' ? 'Map View' : 'Grid View'}</span>
            </Button>
          </div>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none] sm:mx-0 sm:px-0" role="group" aria-label="Filter by what they sell">
            {(codes.size > 0 || organic) && (
              <button type="button" onClick={clearFilters} className={chip(false)}>
                <X aria-hidden="true" className="size-3.5" />
                Clear
              </button>
            )}
            {CODES.map((code) => {
              const Icon = productCodeIcon(code);
              const on = codes.has(code);
              return (
                <button key={code} type="button" aria-pressed={on} onClick={() => toggleCode(code)} className={chip(on)}>
                  <Icon aria-hidden="true" className="size-4" strokeWidth={1.75} />
                  {labels[code]}
                </button>
              );
            })}
            <button
              type="button"
              aria-pressed={organic}
              onClick={() => {
                setOrganic((value) => !value);
                trackEvent('Vendor Filter Changed', { filter: 'organic' });
              }}
              className={chip(organic)}
            >
              <Sprout aria-hidden="true" className="size-4" />
              Organic
            </button>
          </div>
        </div>
      </section>

      <section className="w-full py-6">
        <div className={SITE_FRAME}>
          <p className="mb-4 flex flex-wrap items-center gap-x-1.5 text-sm text-zinc-600 dark:text-zinc-400" aria-live="polite">
            {loading && items.length === 0 ? (
              'Loading vendors...'
            ) : query ? (
              <>
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">{total.toLocaleString()}</span>
                {total === 1 ? 'result' : 'results'} for &ldquo;{query}&rdquo;
              </>
            ) : place && near > 0 && sort !== 'name' ? (
              <>
                <MapPin aria-hidden className="h-4 w-4 text-green-700 dark:text-green-500" />
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">Near {place}</span>
                <span aria-hidden="true">&middot;</span>
                {near.toLocaleString()} {near === 1 ? 'vendor' : 'vendors'} within {NEAR_RADIUS_MILES} mi
              </>
            ) : (
              <>
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">{total.toLocaleString()}</span>
                {total === 1 ? 'vendor' : 'vendors'}
              </>
            )}
          </p>

          {view === 'grid' ? (
            <>
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">
                {items.map((vendor) => (
                  <li key={vendor.slug}>
                    <VendorCard vendor={vendor} />
                  </li>
                ))}
              </ul>
              {items.length === 0 && !loading && (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <Store className="mb-4 h-12 w-12 text-zinc-400" />
                  <h3 className="mb-2 text-lg font-semibold">{failed ? 'Could not load vendors' : 'No vendors found'}</h3>
                  <p className="max-w-[500px] text-sm text-zinc-600 dark:text-zinc-400">
                    {failed ? 'Reload the page, or browse by state below.' : 'Try a different search, or clear a filter.'}
                  </p>
                </div>
              )}
              <div ref={sentinelRef} aria-hidden="true" />
              {(loading || hasMore) && items.length > 0 && (
                <div className="flex flex-col items-center gap-2 py-8">
                  {loading ? (
                    <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-green-600" />
                  ) : (
                    <Button variant="outline" onClick={() => void loadPage(items.length)}>
                      Show more vendors
                    </Button>
                  )}
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">
                    Showing {items.length.toLocaleString()} of {total.toLocaleString()}
                  </p>
                </div>
              )}
              {loading && items.length === 0 && (
                <div className="flex items-center justify-center py-12">
                  <div className="h-10 w-10 animate-spin rounded-full border-b-2 border-green-600" />
                </div>
              )}
            </>
          ) : (
            <div className="flex h-[calc(100vh-17rem)] min-h-[420px] gap-4">
              <div className="hidden w-1/2 flex-col lg:flex">
                <p className="mb-2 text-xs text-zinc-500 dark:text-zinc-400">
                  {mapTotal === 0
                    ? 'No vendors in this map view. Pan or zoom out to find some.'
                    : `Closest ${Math.min(mapTotal, MAP_LIST_SIZE)} of ${mapTotal.toLocaleString()} vendors in view`}
                </p>
                <ScrollArea className="min-h-0 flex-1">
                  <ul className="grid grid-cols-1 gap-3 pr-3 2xl:grid-cols-2">
                    {mapItems.map((vendor) => (
                      <li key={vendor.slug}>
                        <VendorCard vendor={vendor} row />
                      </li>
                    ))}
                  </ul>
                </ScrollArea>
              </div>
              <div className="h-full w-full overflow-hidden rounded-lg lg:w-1/2">
                <VendorsMap points={points} height="100%" center={mapCenter} zoom={location ? 9 : undefined} onViewChange={listMapView} />
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
