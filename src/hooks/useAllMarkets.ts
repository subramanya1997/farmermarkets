'use client';

import { useSyncExternalStore } from 'react';
import type { FarmerMarket } from '@/lib/api';

/** Matches `MAX_LIMIT` in `src/app/api/markets/route.ts`. */
const FETCH_LIMIT = 1000;
/** A copy older than this is refreshed the next time something asks for it. */
const FRESH_MS = 10 * 60 * 1000;
/** Requests at a time while nobody is waiting: enough to finish, never the whole connection. */
const BACKGROUND_CONCURRENCY = 2;

interface MarketsApiResponse {
  data: FarmerMarket[];
  /** `version` names the list the page was cut from; the same on every page of one copy. */
  pagination: { total: number; page: number; limit: number; totalPages: number; version?: string };
}

export interface AllMarketsState {
  /** Every market once `status` is `ready`; empty before. Never a partial list. */
  markets: FarmerMarket[];
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;
}

/**
 * The whole dataset for the explorer's search, filters, sorting and map.
 *
 * `/markets` used to serialize all 8,807 records into its RSC payload, which is
 * what made the page a 16.6 MB HTML response with no links in it. The server
 * now renders a paginated, link-based index, and the explorer's first screen
 * comes ranked from `/api/explore`. This store pulls the full list (slim
 * records, about 1.2 MB compressed) only when the reader does something that
 * needs it, or in the background once the first screen has settled.
 *
 * One copy per visit, shared by every explorer on the way: coming back to the
 * homepage from a market page does not download it again.
 */
const EMPTY: AllMarketsState = { markets: [], status: 'idle', error: null };
let state: AllMarketsState = EMPTY;
let loadedAt = 0;
const listeners = new Set<() => void>();

interface Run {
  controller: AbortController;
  /** Somebody is looking at a spinner: use every connection and do not yield. */
  demanded: boolean;
  speedUp: () => void;
}
let run: Run | null = null;

function publish(next: AllMarketsState) {
  state = next;
  for (const listener of listeners) listener();
}

/** Tries per page before the load gives up: a dropped request on a phone should not cost the whole list. */
const PAGE_ATTEMPTS = 3;
const RETRY_DELAY_MS = 600;

const aborted = () => new DOMException('The dataset load was cancelled', 'AbortError');

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(aborted());
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(aborted());
    };
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * One page of the dataset. `snapshot` only names the copy for caches: every
 * page of one load carries the same value, so a second load can ask past
 * whatever mixed set of pages a cache handed the first.
 */
async function fetchPage(
  page: number,
  signal: AbortSignal,
  background: () => boolean,
  snapshot: string | null
): Promise<MarketsApiResponse> {
  const url = `/api/markets?fields=slim&limit=${FETCH_LIMIT}&page=${page}${snapshot ? `&v=${snapshot}` : ''}`;
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(url, {
        signal,
        // A hint only; browsers without it fetch at the default priority.
        ...(background() ? { priority: 'low' as const } : {}),
      });
      if (!response.ok) throw new Error(`/api/markets returned ${response.status}`);
      return (await response.json()) as MarketsApiResponse;
    } catch (caught) {
      if (signal.aborted || attempt >= PAGE_ATTEMPTS) throw caught;
      await pause(RETRY_DELAY_MS * attempt, signal);
    }
  }
}

/** Every page of the dataset, `concurrency()` requests at a time; rejects with the first failure. */
async function fetchPages(
  signal: AbortSignal,
  abort: () => void,
  background: () => boolean,
  concurrency: (totalPages: number) => number,
  onSpeedUp: (speedUp: () => void) => void,
  snapshot: string | null
): Promise<MarketsApiResponse[]> {
  const first = await fetchPage(1, signal, background, snapshot);
  const totalPages = first.pagination.totalPages;
  const pages: MarketsApiResponse[] = [first];
  let next = 2;
  let failure: { error: unknown } | null = null;
  // A worker never rejects: the first failure is kept, and stops the others.
  const worker = async () => {
    try {
      while (next <= totalPages && !failure) {
        const page = next;
        next += 1;
        pages[page - 1] = await fetchPage(page, signal, background, snapshot);
      }
    } catch (error) {
      failure ??= { error };
      abort();
    }
  };
  const workers: Promise<void>[] = [];
  const startWorkers = (count: number) => {
    while (workers.length < count && workers.length < totalPages - 1) workers.push(worker());
  };
  onSpeedUp(() => startWorkers(totalPages - 1));
  startWorkers(concurrency(totalPages));
  // `workers` can grow while we wait, so wait until it stops growing.
  let settled = 0;
  while (settled < workers.length) {
    settled = workers.length;
    await Promise.all(workers);
  }
  if (failure) throw (failure as { error: unknown }).error;
  return pages;
}

/** The pages as one list. A market on two pages (they shifted between requests) is kept once. */
function joinPages(pages: MarketsApiResponse[]): FarmerMarket[] {
  const seen = new Set<string>();
  const markets: FarmerMarket[] = [];
  for (const page of pages) {
    for (const market of page.data) {
      if (seen.has(market.id)) continue;
      seen.add(market.id);
      markets.push(market);
    }
  }
  return markets;
}

const sameSnapshot = (pages: MarketsApiResponse[]) =>
  new Set(pages.map((page) => page.pagination.version)).size === 1;

/**
 * Start (or speed up) the download. `background` means nobody is waiting:
 * pages come a couple at a time at low priority and `yieldAllMarketsLoad`
 * may cancel it. A later call without it takes the brakes off.
 */
export function loadAllMarkets({ background = false }: { background?: boolean } = {}): void {
  if (run) {
    if (!background && !run.demanded) {
      run.demanded = true;
      run.speedUp();
    }
    return;
  }
  const fresh = state.status === 'ready' && Date.now() - loadedAt < FRESH_MS;
  if (fresh) return;

  const controller = new AbortController();
  const current: Run = { controller, demanded: !background, speedUp: () => {} };
  run = current;
  // A stale copy stays on screen while its replacement loads.
  if (state.status !== 'ready') publish({ markets: [], status: 'loading', error: null });

  const load = (snapshot: string | null) =>
    fetchPages(
      controller.signal,
      () => controller.abort(),
      () => !current.demanded,
      (totalPages) => (current.demanded ? totalPages - 1 : BACKGROUND_CONCURRENCY),
      (speedUp) => {
        current.speedUp = speedUp;
      },
      snapshot
    );

  (async () => {
    try {
      let pages = await load(null);
      // The pages are cached one by one, so around a listing change some can
      // be from before it and some from after: a market would show twice or
      // not at all. Ask once more, past the caches. If the servers still
      // disagree, the list is used as it is, each market once.
      if (!sameSnapshot(pages)) pages = await load(String(Math.floor(Date.now() / 60_000)));
      if (run !== current) return;
      run = null;
      loadedAt = Date.now();
      publish({ markets: joinPages(pages), status: 'ready', error: null });
    } catch (caught) {
      if (run !== current) return;
      run = null;
      controller.abort();
      // A failed refresh keeps the copy the reader already has.
      if (state.status === 'ready') return;
      publish({
        markets: [],
        status: 'error',
        error: caught instanceof Error ? caught.message : 'Failed to load markets',
      });
    }
  })();
}

/**
 * Nobody is waiting on the download any more: what the reader asked for came
 * from somewhere else first. It carries on, and `yieldAllMarketsLoad` may
 * cancel it again. A later `loadAllMarkets()` puts a reader back in line.
 */
export function relaxAllMarketsLoad(): void {
  if (run) run.demanded = false;
}

/**
 * Cancel a background download so a navigation gets the connection. Finished
 * pages stay in the browser's HTTP cache, so starting again later is cheap.
 * Does nothing once a reader is waiting on the data.
 */
export function yieldAllMarketsLoad(): void {
  if (!run || run.demanded) return;
  const current = run;
  run = null;
  current.controller.abort();
  if (state.status === 'loading') publish(EMPTY);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const snapshot = () => state;
const serverSnapshot = () => EMPTY;

export function useAllMarkets(): AllMarketsState {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}
