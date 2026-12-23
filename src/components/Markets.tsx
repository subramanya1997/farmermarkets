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
import { loadAllMarkets, relaxAllMarketsLoad, useAllMarkets, yieldAllMarketsLoad } from "@/hooks/useAllMarkets";
import { preloadExplorerScreen, useExplorerScreen } from "@/hooks/useExplorerScreen";
import { extractFilterOptions } from "@/lib/filters";
import { withDistanceFrom } from "@/lib/marketSearch";
import { onConstrainedConnection } from "@/lib/connection";
import { explorerMatches, isOpeningView, serverCanAnswer, type ExplorerQuery, type ExplorerSort } from "@/lib/explorerQuery";
import { weekdayOf } from "@/lib/marketDisplay";
import { cn } from "@/lib/utils";
import { EAGER_PHOTO_CARDS, EXPLORER_PAGE_SIZE, NEAR_RADIUS_MILES, countriesNearestFirst, type ExplorerInitial } from "@/lib/exploreFirstScreen";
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

/**
 * How long the server may take over the first screen, a search, a filter, a
 * sort or a page before the dataset is fetched beside it. A warm server
 * answers in a few hundred milliseconds; one starting up cold has taken
 * seven seconds.
 */
const SLOW_ANSWER_MS = 1000;

/** Bring the dataset in behind what is on screen, still giving way to a navigation. */
const prepareAllMarkets = () => loadAllMarkets({ background: true });

/** Cards shown beside the map, mirroring what the current view displays. */
const MAP_LIST_SIZE = 20;

/**
 * Counts as the site prints them. The locale is named because this text is
 * rendered on the server as well, and a browser set to another language
 * would otherwise write "9.122" over the server's "9,122".
 */
const count = (value: number) => value.toLocaleString('en-US');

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
 * It opens on a first screen the server ranked for the reader: 36 cards,
 * rendered into the page as `initial` when the page was built for the
 * reader's place, and otherwise fetched from `/api/explore`. Search, filters,
 * sorting and paging run over the whole dataset in the browser once it is
 * there. It is fetched quietly once the first screen has settled, or behind
 * the server's answer when the reader searches or filters before that, and
 * until it lands the server answers each view a page at a time. The map
 * always waits for it.
 */
export function Markets({ initial }: { initial?: ExplorerInitial }) {
  const { markets, status: marketsStatus, error: marketsError } = useAllMarkets();
  const allReady = marketsStatus === 'ready';
  const [view, setView] = useState('grid');
  // Fetch the map style alongside the map's code rather than after it.
  useEffect(() => {
    if (view === 'map') preloadMapStyle();
  }, [view]);
  const [page, setPage] = useState(1);
  // Seeded from `?search=` so the homepage search bar (and the WebSite
  // SearchAction schema) land here with the query applied. Reading `window`
  // is safe: a request with `?search=` is never answered with a page that
  // has the explorer rendered into it (src/lib/explorerVariant.ts), so the
  // server and the browser both start from an empty box there.
  const [searchTerm, setSearchTerm] = useState(() =>
    typeof window === 'undefined'
      ? ''
      : new URLSearchParams(window.location.search).get('search') ?? ''
  );
  const [selectedCountry, setSelectedCountry] = useState('');
  const [activeFilters, setActiveFilters] = useState<Set<string>>(new Set());
  const [sortOrder, setSortOrder] = useState<ExplorerSort>('nearest');
  // Markets inside the map's current viewport, closest first (fed by the map).
  const [mapVisibleMarkets, setMapVisibleMarkets] = useState<FarmerMarket[]>([]);
  const lastTrackedSearch = useRef('');
  const lastTrackedLocation = useRef('');
  
  // Get user's approximate location
  const {
    location,
    loading: locationLoading,
    error: locationError,
    unchecked: locationUnchecked,
  } = useGeolocation(initial);

  // Stable reference: a fresh array literal per render would re-trigger the
  // map's recenter effect (and its moveend events) in a loop.
  const mapCenter = useMemo<[number, number] | undefined>(
    () => (location ? [location.lat, location.lon] : undefined),
    [location]
  );
  
  // What the reader has asked for. Today is read from their own clock, and
  // only ever reaches the server as part of a Today filter.
  const query = useMemo<ExplorerQuery>(
    () => ({
      search: searchTerm,
      country: selectedCountry,
      filters: [...activeFilters],
      sort: sortOrder,
      page,
      today: weekdayOf(new Date()),
    }),
    [searchTerm, selectedCountry, activeFilters, sortOrder, page]
  );
  // The opening view is the one pages are rendered with. Anything past it
  // will want the whole dataset sooner or later.
  const needsAllMarkets = view === 'map' || !isOpeningView(query);
  // Until the dataset is here the server answers the grid; the map needs every market.
  const serverAnswers = !allReady && view === 'grid' && serverCanAnswer(query);
  const screen = useExplorerScreen(location, locationLoading, serverAnswers ? query : null, initial);
  const showingScreen = serverAnswers && screen.data !== null && !screen.failed;
  // The cards on screen answer the view before this one; its own are on
  // their way. The same view ranked for another place is left as it is: that
  // is the page the reader was served, a moment before their own.
  const refreshing = showingScreen && screen.pending && screen.behind !== 'place';
  // The counts on screen belong to another search or filter.
  const countsBehind = refreshing && screen.behind === 'list';
  // Nothing but the dataset can answer: the reader is waiting on it.
  const waitingOnDataset = !allReady && (screen.failed || (needsAllMarkets && !serverAnswers));

  // Fetch the dataset at full speed when the reader is waiting on it. Asked
  // again on every change to the view: that does nothing while a copy is
  // loading or fresh, and after a failed load it is the reader's next search
  // or filter that tries again. When the server has answered a search or a
  // filter instead, the reader is using the explorer: bring the dataset in
  // behind that answer, never ahead of it.
  // A copy already here is asked for again the same way, which replaces it
  // once it is ten minutes old.
  const answered = showingScreen && !screen.pending;
  useEffect(() => {
    if (waitingOnDataset || (allReady && needsAllMarkets)) loadAllMarkets();
    else if (needsAllMarkets && answered && !onConstrainedConnection()) prepareAllMarkets();
  }, [waitingOnDataset, allReady, needsAllMarkets, answered, query, view]);

  // An answer this slow is probably a server starting up cold. Fetch the
  // dataset beside it; whichever lands first is shown. Only when the reader
  // is waiting: for a search, filter, sort or page, or with nothing on screen
  // yet. A page that arrived with its cards is left alone, and so is a
  // reader who asked to save data: they get the server's answer when it comes.
  // The clock starts when the server is asked, not while the explorer is
  // still finding out where the reader is.
  const waitingOnServer = serverAnswers && screen.asked && (needsAllMarkets || screen.data === null);
  const raced = useRef(false);
  useEffect(() => {
    if (!waitingOnServer || onConstrainedConnection()) return;
    const timer = window.setTimeout(() => {
      raced.current = true;
      loadAllMarkets();
    }, SLOW_ANSWER_MS);
    return () => window.clearTimeout(timer);
  }, [waitingOnServer, query]);
  // The server won after all. The reader has their answer, so the download
  // is once more something a followed link may cancel.
  useEffect(() => {
    if (!answered || !raced.current) return;
    raced.current = false;
    relaxAllMarketsLoad();
  }, [answered]);

  // A press on a filter or a page button, before it is let go: ask the server
  // for the view the click will want.
  const preloadView = (changes: Partial<ExplorerQuery>) => {
    const next = { ...query, ...changes };
    if (serverAnswers && next.page >= 1) preloadExplorerScreen(location, next);
  };

  // Otherwise fetch it behind the first screen, and let go of the connection
  // the moment the reader follows a link instead.
  useEffect(() => {
    if (!showingScreen || onConstrainedConnection()) return;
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
  }, [showingScreen]);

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

  // The country filter's choices, the reader's own country first. From the
  // dataset once it is here; until then the server sends them with its answers.
  const datasetCountries = useMemo(() => countriesNearestFirst(marketsWithDistance), [marketsWithDistance]);
  const answeredCountries = screen.data?.countries;
  const countries = allReady ? datasetCountries : answeredCountries ?? datasetCountries;

  // The same matching and ordering the server answers with (`explorerScreen`).
  const filteredMarkets = useMemo(
    () =>
      explorerMatches(
        marketsWithDistance,
        { search: searchTerm, country: selectedCountry, filters: [...activeFilters], sort: sortOrder },
        filterCategories
      ),
    [marketsWithDistance, searchTerm, selectedCountry, activeFilters, filterCategories, sortOrder]
  );

  // Waiting with nothing to show in its place: on the dataset, or on the
  // server's answer to a view changed a moment ago.
  const awaitingScreen = serverAnswers && screen.pending;
  const marketsLoading = !allReady && !showingScreen && (marketsStatus !== 'error' || awaitingScreen);
  const resultCount = showingScreen ? screen.data!.total : filteredMarkets.length;
  const totalPages = Math.ceil(resultCount / ITEMS_PER_PAGE);

  // Markets within reach of the reader, for the one-line results header.
  const nearInDataset = useMemo(
    () =>
      location
        ? filteredMarkets.filter((market) => (market.distance ?? Infinity) <= NEAR_RADIUS_MILES).length
        : 0,
    [filteredMarkets, location]
  );
  const nearCount = showingScreen ? screen.data!.nearCount : nearInDataset;
  // The dataset's failure is no failure of a view the server has answered.
  const shownError = showingScreen ? null : marketsError;
  const place = location ? [location.city, location.state].filter(Boolean).join(', ') : '';

  useEffect(() => {
    const event = settledMarketSearchEvent({
      query: searchTerm,
      country: selectedCountry,
      resultCount,
      loading: marketsLoading || refreshing,
      error: shownError,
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
  }, [searchTerm, selectedCountry, resultCount, marketsLoading, refreshing, shownError]);

  useEffect(() => {
    if (locationLoading || locationUnchecked) return;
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
  }, [location, locationError, locationLoading, locationUnchecked]);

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
    if (showingScreen) return screen.data!.markets;
    const startIndex = (page - 1) * ITEMS_PER_PAGE;
    const endIndex = startIndex + ITEMS_PER_PAGE;
    return filteredMarkets.slice(startIndex, endIndex);
  }, [filteredMarkets, page, showingScreen, screen.data]);

  return (
    <div className="min-h-[calc(100vh-4rem)]">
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
                  setSortOrder(value as ExplorerSort);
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
                            setSortOrder(value as ExplorerSort);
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
        onFilterIntent={(filters) => preloadView({ filters: [...filters], page: 1 })}
        countries={countries}
        selectedCountry={selectedCountry}
        onCountryChange={handleCountryChange}
      />

      {/* Markets Grid/Map Section */}
      <section className="w-full py-8">
        <div className={SITE_FRAME}>
          <p className="mb-5 flex flex-wrap items-center gap-x-1.5 text-sm text-zinc-600 dark:text-zinc-400" aria-live="polite">
            {marketsLoading || refreshing ? (
              'Loading markets...'
            ) : searchTerm ? (
              <>
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                  {count(resultCount)}
                </span>
                {resultCount === 1 ? 'result' : 'results'} for &ldquo;{searchTerm.trim()}&rdquo;
              </>
            ) : selectedCountry ? (
              <>
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">{selectedCountry}</span>
                <span aria-hidden="true">&middot;</span>
                {count(resultCount)} {resultCount === 1 ? 'market' : 'markets'}
              </>
            ) : place && nearCount > 0 && sortOrder === 'nearest' ? (
              <>
                <MapPin aria-hidden className="h-4 w-4 text-green-700 dark:text-green-500" />
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">Near {place}</span>
                <span aria-hidden="true">&middot;</span>
                {count(nearCount)} {nearCount === 1 ? 'market' : 'markets'} within {NEAR_RADIUS_MILES} mi
              </>
            ) : (
              <>
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                  {count(resultCount)}
                </span>
                {resultCount === 1 ? 'market' : 'markets'}
              </>
            )}
          </p>
          {view === 'grid' ? (
            <>
              {/* A photo card takes two columns (photo beside text) so it stays as tall
                  as its neighbours; dense packing fills the gaps it leaves. */}
              <div
                className={cn(RESULTS_GRID, refreshing && 'opacity-60 transition-opacity')}
                aria-busy={refreshing || undefined}
              >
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
              {resultCount === 0 && !marketsLoading && !refreshing && (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <Store className="w-12 h-12 text-zinc-400 mb-4" />
                  <h3 className="text-lg font-semibold mb-2">
                    {shownError ? 'Could Not Load Markets' : 'No Markets Found'}
                  </h3>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-[500px]">
                    {shownError
                      ? 'Check your connection and try again, or browse by state below.'
                      : 'Try a different search, or clear a filter.'}
                  </p>
                  {shownError && (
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
                    : `Closest ${Math.min(mapVisibleMarkets.length, MAP_LIST_SIZE)} of ${count(mapVisibleMarkets.length)} markets in view`}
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
                disabled={page <= 1 || countsBehind}
                onPointerEnter={() => preloadView({ page: page - 1 })}
                onPointerDown={() => preloadView({ page: page - 1 })}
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
                disabled={page >= totalPages || countsBehind}
                onPointerEnter={() => preloadView({ page: page + 1 })}
                onPointerDown={() => preloadView({ page: page + 1 })}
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
