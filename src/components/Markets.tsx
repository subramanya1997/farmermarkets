"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { FarmerMarket } from "@/lib/api";
import { Search, Map as MapIcon, Grid, Store, MapPin, ArrowUpDown, SlidersHorizontal } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useState, useEffect, useMemo, useRef } from "react";
import { MarketCard } from "@/components/MarketCard";
import { photoSpan } from "@/lib/marketCard";
import { FilterBar } from "@/components/FilterBar";
import dynamic from "next/dynamic";
import { preloadMapStyle } from "@/components/mapStyle";
import { useGeolocation } from "@/hooks/useGeolocation";
import { loadAllMarkets, useAllMarkets, yieldAllMarketsLoad } from "@/hooks/useAllMarkets";
import { useFirstScreen } from "@/hooks/useFirstScreen";
import { extractFilterOptions, applyFilters } from "@/lib/filters";
import { searchMarkets, distanceSortKey, recommendedOrder, withDistanceFrom } from "@/lib/marketSearch";
import { EAGER_PHOTO_CARDS, EXPLORER_PAGE_SIZE, NEAR_RADIUS_MILES } from "@/lib/exploreFirstScreen";
import { MarketCardSkeletons, RESULTS_GRID } from "@/components/MarketsSkeleton";
import { trackEvent } from "@/lib/analytics";
import { settledMarketSearchEvent } from '@/lib/searchAnalytics';
import { SITE_FRAME } from "@/lib/ui";

/** Shared with the server, which ranks page one itself (`exploreFirstScreen.ts`). */
const ITEMS_PER_PAGE = EXPLORER_PAGE_SIZE;

/**
 * How long the first screen sits before the full dataset starts loading
 * behind it, so its own photos get the connection first.
 */
const BACKGROUND_LOAD_DELAY_MS = 2500;

/** After a click that might have been a navigation, how long before the background load resumes. */
const BACKGROUND_RESUME_DELAY_MS = 4000;

/** True on connections where an unrequested megabyte is not a favour. */
function onConstrainedConnection(): boolean {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return Boolean(connection?.saveData) || /(^|-)2g$/.test(connection?.effectiveType ?? '');
}

/** The reader reached for search or a filter: start on the dataset now, still giving way to a navigation. */
const prepareAllMarkets = () => loadAllMarkets({ background: true });

/** Cards shown beside the map, mirroring what the current view displays. */
const MAP_LIST_SIZE = 20;

const MarketsMap = dynamic(() => import("@/components/MarketMap"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center">
      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-green-600" />
    </div>
  ),
});

/**
 * The interactive explorer: search, a short row of filters, results nearest
 * first, and a grid/map toggle. Pages supply their own heading; this renders
 * none.
 *
 * It opens on a first screen the server ranked for the reader (36 cards from
 * `/api/explore`). Everything else it can do (search, filter, sort, the map,
 * page two) runs over the whole dataset in the browser, which is fetched when
 * the reader first reaches for one of those, or quietly once the first
 * screen has settled.
 */
export function Markets() {
  const { markets, status: marketsStatus, error: marketsError } = useAllMarkets();
  const allReady = marketsStatus === 'ready';
  const [view, setView] = useState('grid');
  // Fetch the map style alongside the map's code rather than after it.
  useEffect(() => {
    if (view === 'map') preloadMapStyle();
  }, [view]);
  const [page, setPage] = useState(1);
  // Seeded from `?search=` so the homepage search bar (and the WebSite
  // SearchAction schema) land here with the query applied. Safe to read
  // `window` directly: this component is loaded with `ssr: false`.
  const [searchTerm, setSearchTerm] = useState(() =>
    typeof window === 'undefined'
      ? ''
      : new URLSearchParams(window.location.search).get('search') ?? ''
  );
  const [selectedCountry, setSelectedCountry] = useState('');
  const [activeFilters, setActiveFilters] = useState<Set<string>>(new Set());
  const [sortOrder, setSortOrder] = useState<'nearest' | 'distance' | 'name'>('nearest');
  // Markets inside the map's current viewport, closest first (fed by the map).
  const [mapVisibleMarkets, setMapVisibleMarkets] = useState<FarmerMarket[]>([]);
  const lastTrackedSearch = useRef('');
  const lastTrackedLocation = useRef('');
  
  // Get user's approximate location
  const { location, loading: locationLoading, error: locationError } = useGeolocation();

  // Stable reference: a fresh array literal per render would re-trigger the
  // map's recenter effect (and its moveend events) in a loop.
  const mapCenter = useMemo<[number, number] | undefined>(
    () => (location ? [location.lat, location.lon] : undefined),
    [location]
  );
  
  // The plain opening view is the one the server's first screen answers.
  const needsAllMarkets =
    Boolean(searchTerm) ||
    Boolean(selectedCountry) ||
    activeFilters.size > 0 ||
    sortOrder !== 'nearest' ||
    view === 'map' ||
    page > 1;
  const firstScreen = useFirstScreen(location, locationLoading, !allReady);
  const showingFirstScreen = !allReady && !needsAllMarkets && firstScreen.data !== null;

  // Fetch the dataset as soon as the view needs it, or the first screen failed.
  // Asked again on every change to the view: that does nothing while a copy is
  // loading or fresh, and after a failed load it is the reader's next search
  // or filter that tries again.
  useEffect(() => {
    if (needsAllMarkets || firstScreen.failed) loadAllMarkets();
  }, [needsAllMarkets, firstScreen.failed, searchTerm, selectedCountry, activeFilters, sortOrder, view, page]);

  // Otherwise fetch it behind the first screen, and let go of the connection
  // the moment the reader follows a link instead.
  useEffect(() => {
    if (!showingFirstScreen || onConstrainedConnection()) return;
    let timer = window.setTimeout(prepareAllMarkets, BACKGROUND_LOAD_DELAY_MS);
    const yieldToNavigation = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('a[href]')) return;
      yieldAllMarketsLoad();
      // A link that opened elsewhere leaves this page up: pick the load back up.
      window.clearTimeout(timer);
      timer = window.setTimeout(prepareAllMarkets, BACKGROUND_RESUME_DELAY_MS);
    };
    document.addEventListener('click', yieldToNavigation, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('click', yieldToNavigation, true);
    };
  }, [showingFirstScreen]);

  const marketsInSelectedCountry = useMemo(() => (
    selectedCountry ? markets.filter((market) => market.country === selectedCountry) : markets
  ), [markets, selectedCountry]);

  // Product and payment counts should describe the country currently being
  // viewed. Until the dataset is here, every filter is offered.
  const filterCategories = useMemo(
    () => extractFilterOptions(marketsInSelectedCountry, new Date(), { keepEmpty: !allReady }),
    [marketsInSelectedCountry, allReady]
  );

  // Add distance to markets and sort by proximity
  const marketsWithDistance = useMemo(() => withDistanceFrom(markets, location), [markets, location]);

  const countries = useMemo(() => {
    // Rank countries by how close their nearest market is to the reader, so
    // the dropdown leads with where they are. With no location every
    // distance is Infinity and the list falls back to alphabetical.
    const stats = new Map<string, { count: number; nearest: number }>();
    for (const market of marketsWithDistance) {
      if (!market.country) continue;
      const distance = market.distance ?? Infinity;
      const entry = stats.get(market.country);
      if (entry) {
        entry.count += 1;
        if (distance < entry.nearest) entry.nearest = distance;
      } else {
        stats.set(market.country, { count: 1, nearest: distance });
      }
    }
    return [...stats.entries()]
      .map(([name, { nearest }]) => ({ name, nearest }))
      .sort((left, right) =>
        left.nearest !== right.nearest
          ? left.nearest - right.nearest
          : left.name.localeCompare(right.name)
      )
      .map((country) => country.name);
  }, [marketsWithDistance]);
  
  const filteredMarkets = useMemo(() => {
    let filtered = marketsWithDistance;

    // Relevance-ranked search: field-weighted text match, plus verification
    // and proximity boosts (`src/lib/marketSearch.ts`).
    if (searchTerm) {
      filtered = searchMarkets(filtered, searchTerm);
    }

    if (selectedCountry) {
      filtered = filtered.filter((market) => market.country === selectedCountry);
    }

    filtered = applyFilters(filtered, activeFilters, filterCategories);

    if (sortOrder === 'name') {
      // A-Z is an explicit browse order; keep it purely alphabetical.
      filtered = [...filtered].sort((left, right) =>
        left.name.localeCompare(right.name, 'en', { sensitivity: 'base' })
      );
    } else if (sortOrder === 'distance') {
      // Plain distance, for a reader who wants the closest market whatever it lists.
      filtered = [...filtered].sort((left, right) => distanceSortKey(left) - distanceSortKey(right));
    } else if (!searchTerm) {
      // Recommended browse order: the reader's area first, and inside it the
      // listings that tell a visitor the most (hours, website, social pages).
      filtered = recommendedOrder(filtered);
    }
    // With a search term under the recommended order, the relevance order already
    // folds distance and verification in, so it stands as-is.

    return filtered;
  }, [marketsWithDistance, searchTerm, selectedCountry, activeFilters, filterCategories, sortOrder]);

  // Waiting on the dataset with nothing to show in its place.
  const marketsLoading = !allReady && !showingFirstScreen && marketsStatus !== 'error';
  const resultCount = showingFirstScreen ? firstScreen.data!.total : filteredMarkets.length;
  const totalPages = Math.ceil(resultCount / ITEMS_PER_PAGE);

  // Markets within reach of the reader, for the one-line results header.
  const nearInDataset = useMemo(
    () =>
      location
        ? filteredMarkets.filter((market) => (market.distance ?? Infinity) <= NEAR_RADIUS_MILES).length
        : 0,
    [filteredMarkets, location]
  );
  const nearCount = showingFirstScreen ? firstScreen.data!.nearCount : nearInDataset;
  const place = location ? [location.city, location.state].filter(Boolean).join(', ') : '';

  useEffect(() => {
    const event = settledMarketSearchEvent({
      query: searchTerm,
      country: selectedCountry,
      resultCount,
      loading: marketsLoading,
      error: marketsError,
    });
    if (!event) return;

    const eventKey = JSON.stringify(event);
    const timer = window.setTimeout(() => {
      if (lastTrackedSearch.current === eventKey) return;
      lastTrackedSearch.current = eventKey;
      trackEvent('Market Search', event);
      if (event.zero_results) trackEvent('Market Search No Results', event);
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [searchTerm, selectedCountry, resultCount, marketsLoading, marketsError]);

  useEffect(() => {
    if (locationLoading) return;
    const locationKey = location
      ? [location.state, location.country].filter(Boolean).join('|')
      : 'unavailable';
    if (lastTrackedLocation.current === locationKey) return;
    lastTrackedLocation.current = locationKey;

    trackEvent(location ? 'Approximate Location Resolved' : 'Approximate Location Unavailable', {
      state: location?.state,
      country: location?.country,
      source: 'ip_lookup',
      reason: location ? undefined : locationError ? 'lookup_failed' : 'not_available'
    });
  }, [location, locationError, locationLoading]);

  const handleCountryChange = (country: string) => {
    setSelectedCountry(country);
    setActiveFilters(new Set());
    setPage(1);
    trackEvent('Country Filter Changed', { country: country || 'All countries' });
  };

  const handleFilterChange = (filters: Set<string>) => {
    setActiveFilters(filters);
    setPage(1);
  };

  const toggleView = () => {
    const nextView = view === 'grid' ? 'map' : 'grid';
    setView(nextView);
    trackEvent('Market View Changed', { view: nextView, result_count: resultCount });
  };

  const changePage = (nextPage: number) => {
    setPage(nextPage);
    trackEvent('Market Results Page Changed', {
      page: nextPage,
      country: selectedCountry || 'All countries',
      result_count: resultCount
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Memoize the current page items calculation to prevent unnecessary recalculation
  const currentMarkets = useMemo(() => {
    if (showingFirstScreen) return firstScreen.data!.markets;
    const startIndex = (page - 1) * ITEMS_PER_PAGE;
    const endIndex = startIndex + ITEMS_PER_PAGE;
    return filteredMarkets.slice(startIndex, endIndex);
  }, [filteredMarkets, page, showingFirstScreen, firstScreen.data]);

  return (
    <div className="min-h-[calc(100vh-4rem)]">
      {/* Search, sort, view and filters all run over the whole dataset, so a
          touch or a tab into any of them starts fetching it. */}
      <div className="contents" onPointerDownCapture={prepareAllMarkets} onFocusCapture={prepareAllMarkets}>
      {/* Google-style Search Bar */}
      <section className="sticky top-16 z-10 w-full py-4 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800">
        <div className={SITE_FRAME}>
          <div className="flex flex-col gap-3">
            {/* One row on every size. Phones: search takes ~75% and the other
                controls collapse into one options sheet. Mid-size screens:
                icon-only controls. Large screens: full labels. */}
            <div className="flex flex-row items-center gap-2">
              <div className="relative min-w-0 flex-1">
                <div className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none">
                  <Search className="h-4 w-4 text-gray-400" />
                </div>
                <Input
                  type="text"
                  placeholder="Search markets by name, location..."
                  value={searchTerm}
                  onChange={(event) => {
                    setSearchTerm(event.target.value);
                    setPage(1);
                  }}
                  className="pl-10 pr-4 py-2 w-full bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-full focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-transparent"
                />
              </div>
              <Select
                value={sortOrder}
                onValueChange={(value) => {
                  setSortOrder(value as 'nearest' | 'distance' | 'name');
                  setPage(1);
                  trackEvent('Market Sort Changed', { sort: value });
                }}
              >
                <SelectTrigger
                  aria-label="Sort markets"
                  className="hidden h-10 w-auto shrink-0 rounded-full border-zinc-300 bg-white pl-3 data-[size=default]:h-10 dark:border-zinc-700 dark:bg-zinc-800 md:flex lg:w-44"
                >
                  <ArrowUpDown className="h-4 w-4 shrink-0 text-zinc-400" />
                  <span className="hidden flex-1 truncate text-left lg:block">
                    <SelectValue />
                  </span>
                </SelectTrigger>
                <SelectContent position="popper">
                  <SelectItem value="nearest">{searchTerm ? 'Best match' : 'Recommended'}</SelectItem>
                  {location && <SelectItem value="distance">Nearest</SelectItem>}
                  <SelectItem value="name">Name A-Z</SelectItem>
                </SelectContent>
              </Select>
              <Button
                variant="outline"
                aria-label={view === 'grid' ? 'Map view' : 'Grid view'}
                className="hidden h-10 shrink-0 whitespace-nowrap rounded-full border-zinc-300 bg-white px-3 text-sm font-normal dark:border-zinc-700 dark:bg-zinc-800 md:flex lg:px-4"
                onClick={toggleView}
              >
                {view === 'grid' ? (
                  <>
                    <MapIcon className="h-4 w-4 lg:mr-2" />
                    <span className="hidden lg:inline">Map View</span>
                  </>
                ) : (
                  <>
                    <Grid className="h-4 w-4 lg:mr-2" />
                    <span className="hidden lg:inline">Grid View</span>
                  </>
                )}
              </Button>

              {/* Phone: view and sort fold into one sheet; filters sit in the
                  chip row below on every screen size. */}
              <Sheet>
                <SheetTrigger asChild>
                  <Button
                    variant="outline"
                    aria-label="View and sort options"
                    className="h-10 w-10 shrink-0 rounded-full border-zinc-300 bg-white p-0 dark:border-zinc-700 dark:bg-zinc-800 md:hidden"
                  >
                    <SlidersHorizontal className="h-4 w-4" />
                  </Button>
                </SheetTrigger>
                <SheetContent side="bottom" className="max-h-[85vh] rounded-t-2xl">
                  <SheetHeader className="pb-0">
                    <SheetTitle>Options</SheetTitle>
                  </SheetHeader>
                  <div className="overflow-y-auto px-4 pb-8">
                    <div className="space-y-6">
                      <div>
                        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                          View
                        </p>
                        <Tabs
                          value={view}
                          onValueChange={(value) => value !== view && toggleView()}
                        >
                          <TabsList className="h-11 w-full rounded-full p-1">
                            <TabsTrigger value="grid" className="rounded-full">
                              <Grid className="mr-2 h-4 w-4" />
                              Grid
                            </TabsTrigger>
                            <TabsTrigger value="map" className="rounded-full">
                              <MapIcon className="mr-2 h-4 w-4" />
                              Map
                            </TabsTrigger>
                          </TabsList>
                        </Tabs>
                      </div>
                      <div>
                        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                          Sort
                        </p>
                        <Tabs
                          value={sortOrder}
                          onValueChange={(value) => {
                            setSortOrder(value as 'nearest' | 'distance' | 'name');
                            setPage(1);
                            trackEvent('Market Sort Changed', { sort: value });
                          }}
                        >
                          <TabsList className="h-11 w-full rounded-full p-1">
                            <TabsTrigger value="nearest" className="rounded-full">
                              {searchTerm ? 'Best match' : 'Recommended'}
                            </TabsTrigger>
                            {location && (
                              <TabsTrigger value="distance" className="rounded-full">
                                Nearest
                              </TabsTrigger>
                            )}
                            <TabsTrigger value="name" className="rounded-full">
                              Name A-Z
                            </TabsTrigger>
                          </TabsList>
                        </Tabs>
                      </div>
                    </div>
                  </div>
                </SheetContent>
              </Sheet>
            </div>
          </div>
        </div>
      </section>

      <FilterBar
        categories={filterCategories}
        activeFilters={activeFilters}
        onFilterChange={handleFilterChange}
        countries={countries}
        selectedCountry={selectedCountry}
        onCountryChange={handleCountryChange}
      />
      </div>

      {/* Markets Grid/Map Section */}
      <section className="w-full py-8">
        <div className={SITE_FRAME}>
          <p className="mb-5 flex flex-wrap items-center gap-x-1.5 text-sm text-zinc-600 dark:text-zinc-400" aria-live="polite">
            {marketsLoading ? (
              'Loading markets...'
            ) : searchTerm ? (
              <>
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                  {resultCount.toLocaleString()}
                </span>
                {resultCount === 1 ? 'result' : 'results'} for &ldquo;{searchTerm.trim()}&rdquo;
              </>
            ) : selectedCountry ? (
              <>
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">{selectedCountry}</span>
                <span aria-hidden="true">&middot;</span>
                {resultCount.toLocaleString()} {resultCount === 1 ? 'market' : 'markets'}
              </>
            ) : place && nearCount > 0 && sortOrder === 'nearest' ? (
              <>
                <MapPin aria-hidden className="h-4 w-4 text-green-700 dark:text-green-500" />
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">Near {place}</span>
                <span aria-hidden="true">&middot;</span>
                {nearCount.toLocaleString()} {nearCount === 1 ? 'market' : 'markets'} within {NEAR_RADIUS_MILES} mi
              </>
            ) : (
              <>
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                  {resultCount.toLocaleString()}
                </span>
                {resultCount === 1 ? 'market' : 'markets'}
              </>
            )}
          </p>
          {view === 'grid' ? (
            <>
              {/* A photo card takes two columns (photo beside text) so it stays as tall
                  as its neighbours; dense packing fills the gaps it leaves. */}
              <div className={RESULTS_GRID}>
                {marketsLoading ? (
                  <MarketCardSkeletons />
                ) : (
                  currentMarkets.map((market, index) => (
                    <MarketCard
                      key={market.id}
                      market={market}
                      className={photoSpan(market, 'sm:col-span-2')}
                      eagerPhoto={index < EAGER_PHOTO_CARDS}
                    />
                  ))
                )}
              </div>
              {resultCount === 0 && !marketsLoading && (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <Store className="w-12 h-12 text-zinc-400 mb-4" />
                  <h3 className="text-lg font-semibold mb-2">
                    {marketsError ? 'Could Not Load Markets' : 'No Markets Found'}
                  </h3>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-[500px]">
                    {marketsError
                      ? 'Check your connection and try again, or browse by state below.'
                      : 'Try a different search, or clear a filter.'}
                  </p>
                  {marketsError && (
                    <Button variant="outline" className="mt-4 rounded-full" onClick={() => loadAllMarkets()}>
                      Try again
                    </Button>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="flex h-[calc(100vh-16rem)] gap-4">
              {/* What the map shows, as cards: closest first, desktop only. */}
              <div className="hidden w-1/2 flex-col lg:flex">
                <p className="mb-2 text-xs text-zinc-500 dark:text-zinc-400">
                  {marketsLoading
                    ? 'Loading markets...'
                    : marketsError
                    ? 'Could not load markets. Switch back to the list to try again.'
                    : mapVisibleMarkets.length === 0
                    ? 'No markets in this map view. Pan or zoom out to find some.'
                    : `Closest ${Math.min(mapVisibleMarkets.length, MAP_LIST_SIZE)} of ${mapVisibleMarkets.length.toLocaleString()} markets in view`}
                </p>
                <ScrollArea className="min-h-0 flex-1">
                  <div className="grid grid-flow-row-dense grid-cols-1 gap-3 pr-3 xl:grid-cols-2">
                    {mapVisibleMarkets.slice(0, MAP_LIST_SIZE).map((market) => (
                      <MarketCard key={market.id} market={market} className={photoSpan(market, 'xl:col-span-2')} />
                    ))}
                  </div>
                </ScrollArea>
              </div>
              {/* Zoom 9 shows roughly a 50 mile radius around the reader; the
                  map itself only renders markers inside the current view. */}
              <div className="h-full w-full overflow-hidden rounded-lg lg:w-1/2">
                <MarketsMap
                  markets={filteredMarkets}
                  height="100%"
                  center={mapCenter}
                  zoom={location ? 9 : undefined}
                  onVisibleMarketsChange={setMapVisibleMarkets}
                />
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Pagination Section (grid only: the map paginates by panning) */}
      {view === 'grid' && resultCount > 0 && !marketsLoading && (
        <section className="w-full py-4 sm:py-6">
          <div className={SITE_FRAME}>
            <div className="flex items-center justify-between">
              <Button
                variant="outline"
                size="sm"
                disabled={page === 1}
                onClick={() => changePage(page - 1)}
              >
                Previous
              </Button>
              <span className="text-sm text-zinc-600 dark:text-zinc-400">
                Page {page} of {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page === totalPages}
                onClick={() => changePage(page + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
