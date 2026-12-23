/**
 * What a reader can ask the market explorer for, and the one way to answer.
 *
 * The explorer answers from the whole dataset once the browser holds it. That
 * download is about 1.2 MB, so until it is in, the server answers instead, a
 * page of cards at a time (`/api/explore`). Both go through `explorerMatches`,
 * so the cards on screen do not change when the dataset arrives.
 */

import type { FarmerMarket } from '@/lib/api';
import {
  EXPLORER_PAGE_SIZE,
  NEAR_RADIUS_MILES,
  countriesNearestFirst,
  firstScreenUrl,
  roundCoordinate,
  type FirstScreen,
} from './exploreFirstScreen.ts';
import { applyFilters, extractFilterOptions, type FilterCategory } from './filters.ts';
import {
  distanceSortKey,
  recommendedOrder,
  searchMarkets,
  tokenizeQuery,
  withDistanceFrom,
  type BrowseOrigin,
} from './marketSearch.ts';
import type { Weekday } from './seo.ts';

export const EXPLORER_SORTS = ['nearest', 'distance', 'name'] as const;
export type ExplorerSort = (typeof EXPLORER_SORTS)[number];

const WEEKDAYS: readonly Weekday[] = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

/** Everything about the explorer's view except where the reader is. */
export interface ExplorerQuery {
  /** The search box as typed. */
  search: string;
  /** A country name as the dataset spells it, or '' for all. */
  country: string;
  /** Active filter ids (`src/lib/filters.ts`). */
  filters: readonly string[];
  sort: ExplorerSort;
  /** 1-based page of the grid. */
  page: number;
  /** The reader's weekday, which is what the Today filter means. */
  today: Weekday;
}

/** The longest search the server is asked about; a longer one waits for the dataset. */
const MAX_SEARCH_LENGTH = 80;
const MAX_COUNTRY_LENGTH = 60;
const MAX_PAGE = 1000;

/** One `Intl.Collator` for the A to Z order: `localeCompare` builds one per comparison. */
const byName = new Intl.Collator('en', { sensitivity: 'base' });

/** True for the view the explorer opens on, which is the one pages are rendered with. */
export function isOpeningView(query: ExplorerQuery): boolean {
  return (
    !query.search &&
    !query.country &&
    query.filters.length === 0 &&
    query.sort === 'nearest' &&
    query.page === 1
  );
}

/** The search as the server is asked it: lowercase words, one space apart. */
function searchWords(search: string): string {
  return tokenizeQuery(search).join(' ');
}

/**
 * Whether the server can stand in for the dataset on this view. A search
 * with no letters or digits in it matches everything in an order of its own,
 * and a very long one is not worth a cache entry: both wait for the dataset.
 */
export function serverCanAnswer(query: ExplorerQuery): boolean {
  if (query.page < 1 || query.page > MAX_PAGE || query.country.length > MAX_COUNTRY_LENGTH) return false;
  if (!query.search) return true;
  const words = searchWords(query.search);
  return words.length > 0 && words.length <= MAX_SEARCH_LENGTH;
}

/**
 * Every market the view matches, in the order the grid shows them.
 * `located` is the dataset through `withDistanceFrom`; `categories` are the
 * filters on offer, whose Today already knows the reader's weekday.
 */
export function explorerMatches<M extends FarmerMarket>(
  located: M[],
  query: Pick<ExplorerQuery, 'search' | 'country' | 'filters' | 'sort'>,
  categories: FilterCategory[]
): M[] {
  let matches = located;

  // Relevance-ranked search: field-weighted text match, plus verification
  // and proximity boosts (`src/lib/marketSearch.ts`).
  if (query.search) matches = searchMarkets(matches, query.search) as M[];
  if (query.country) matches = matches.filter((market) => market.country === query.country);
  matches = applyFilters(matches, new Set(query.filters), categories) as M[];

  if (query.sort === 'name') {
    // A to Z is an explicit browse order; keep it purely alphabetical.
    return [...matches].sort((left, right) => byName.compare(left.name, right.name));
  }
  if (query.sort === 'distance') {
    // Plain distance, for a reader who wants the closest market whatever it lists.
    return [...matches].sort((left, right) => distanceSortKey(left) - distanceSortKey(right));
  }
  // Recommended browse order: the reader's area first, and inside it the
  // listings that tell a visitor the most (hours, website, social pages).
  // Under a search the relevance order already folds distance and
  // verification in, so it stands as it is.
  return query.search ? matches : recommendedOrder(matches);
}

/** One page of the view for a reader at `origin`, as the server answers it. */
export function explorerScreen(
  records: FarmerMarket[],
  origin: BrowseOrigin | null | undefined,
  query: ExplorerQuery
): FirstScreen {
  const categories = extractFilterOptions([], query.today, { keepEmpty: true });
  const located = withDistanceFrom(records, origin);
  const matches = explorerMatches(located, query, categories);
  const start = (query.page - 1) * EXPLORER_PAGE_SIZE;
  return {
    markets: matches.slice(start, start + EXPLORER_PAGE_SIZE),
    total: matches.length,
    nearCount: origin
      ? matches.filter((market) => (market.distance ?? Infinity) <= NEAR_RADIUS_MILES).length
      : 0,
    countries: countriesNearestFirst(located),
  };
}

/**
 * Where the browser asks for a view. One spelling per view, so readers in
 * one town asking the same thing share a cached answer, and the opening view
 * is the address the first screen has always had.
 */
export function explorerScreenUrl(
  location: { lat: number; lon: number } | null,
  query: ExplorerQuery
): string {
  const base = firstScreenUrl(location);
  const params = new URLSearchParams();
  if (query.search) params.set('q', searchWords(query.search));
  if (query.country) params.set('country', query.country);
  if (query.filters.length > 0) {
    const filters = [...new Set(query.filters)].sort();
    params.set('f', filters.join(','));
    if (filters.includes('today')) params.set('day', query.today);
  }
  if (query.sort !== 'nearest') params.set('sort', query.sort);
  if (query.page !== 1) params.set('page', String(query.page));
  const extra = params.toString();
  if (!extra) return base;
  return `${base}${base.includes('?') ? '&' : '?'}${extra}`;
}

const FILTER_IDS: ReadonlySet<string> = new Set(
  extractFilterOptions([], 'Sunday', { keepEmpty: true }).flatMap((category) =>
    category.options.map((option) => option.id)
  )
);

export type ExplorerRequest =
  | { ok: true; origin: BrowseOrigin | null; query: ExplorerQuery }
  | { ok: false; error: string };

/** Reads `/api/explore`'s query string; anything it does not understand is refused, not guessed at. */
export function parseExplorerParams(params: URLSearchParams): ExplorerRequest {
  const refuse = (error: string): ExplorerRequest => ({ ok: false, error });

  const latParam = params.get('lat');
  const lonParam = params.get('lon');
  let origin: BrowseOrigin | null = null;
  if (latParam !== null || lonParam !== null) {
    const lat = Number(latParam);
    const lon = Number(lonParam);
    if (
      latParam === null ||
      lonParam === null ||
      latParam.trim() === '' ||
      lonParam.trim() === '' ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      Math.abs(lat) > 90 ||
      Math.abs(lon) > 180
    ) {
      return refuse('lat must be between -90 and 90 and lon must be between -180 and 180');
    }
    origin = { lat: roundCoordinate(lat), lon: roundCoordinate(lon) };
  }

  const search = params.get('q') ?? '';
  if (search.length > MAX_SEARCH_LENGTH) return refuse(`q must be at most ${MAX_SEARCH_LENGTH} characters`);
  if (search && tokenizeQuery(search).length === 0) return refuse('q has nothing to search for');

  const country = params.get('country') ?? '';
  if (country.length > MAX_COUNTRY_LENGTH) return refuse('country is too long');

  const filters = (params.get('f') ?? '').split(',').filter(Boolean);
  if (filters.some((id) => !FILTER_IDS.has(id))) return refuse('f names a filter that does not exist');

  const sort = (params.get('sort') ?? 'nearest') as ExplorerSort;
  if (!EXPLORER_SORTS.includes(sort)) return refuse(`sort must be one of ${EXPLORER_SORTS.join(', ')}`);

  const pageParam = params.get('page');
  const page = pageParam === null ? 1 : Number(pageParam);
  if (!Number.isInteger(page) || page < 1 || page > MAX_PAGE) return refuse(`page must be between 1 and ${MAX_PAGE}`);

  const dayParam = params.get('day');
  if (dayParam !== null && !WEEKDAYS.includes(dayParam as Weekday)) return refuse('day must be a weekday name');
  if (filters.includes('today') && dayParam === null) return refuse('the today filter needs day');

  return {
    ok: true,
    origin,
    query: { search, country, filters, sort, page, today: (dayParam as Weekday | null) ?? 'Sunday' },
  };
}
