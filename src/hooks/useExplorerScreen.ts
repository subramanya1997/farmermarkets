'use client';

import { useEffect, useRef, useState } from 'react';
import type { UserLocation } from '@/hooks/useGeolocation';
import type { ExplorerInitial, FirstScreen } from '@/lib/exploreFirstScreen';
import { explorerScreenUrl, isOpeningView, serverCanAnswer, type ExplorerQuery } from '@/lib/explorerQuery';

/**
 * How long to wait for the reader's location before showing the first screen
 * without one. With the edge's hint (src/lib/geoHint.ts) or a recent lookup
 * the location is known at once and this never runs.
 */
const LOCATION_GRACE_MS = 1000;

/** How long the search box must sit still before the server is asked about it. */
const TYPING_PAUSE_MS = 120;

/** Answers kept for the visit; the oldest go first. */
const KEPT_ANSWERS = 80;

/** A request that has not answered by now has failed; the explorer falls back to the dataset. */
const ANSWER_TIMEOUT_MS = 10_000;

/** The view every explorer page opens on, and is rendered with. */
const OPENING: ExplorerQuery = { search: '', country: '', filters: [], sort: 'nearest', page: 1, today: 'Sunday' };

// Answers by URL, kept for the visit: returning to a view paints at once.
const answers = new Map<string, FirstScreen>();
const requests = new Map<string, Promise<FirstScreen>>();

function keep(url: string, answer: FirstScreen) {
  answers.delete(url);
  answers.set(url, answer);
  for (const oldest of answers.keys()) {
    if (answers.size <= KEPT_ANSWERS) break;
    answers.delete(oldest);
  }
}

async function requestScreen(url: string): Promise<FirstScreen> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ANSWER_TIMEOUT_MS);
  try {
    // The reader is looking at this one; the dataset behind it is fetched at low priority.
    const response = await fetch(url, { priority: 'high', signal: controller.signal });
    if (!response.ok) throw new Error(`${url} returned ${response.status}`);
    return (await response.json()) as FirstScreen;
  } finally {
    clearTimeout(timer);
  }
}

function fetchScreen(url: string): Promise<FirstScreen> {
  let request = requests.get(url);
  if (!request) {
    request = requestScreen(url).then((answer) => {
      keep(url, answer);
      return answer;
    });
    // Finished either way: a later ask for the same view reads `answers` or tries again.
    request.then(
      () => requests.delete(url),
      () => requests.delete(url)
    );
    requests.set(url, request);
  }
  return request;
}

/**
 * Start on a view the reader is about to ask for: a filter or a page button
 * pressed and not yet let go. The answer is then already on its way, or here,
 * when the click lands.
 */
export function preloadExplorerScreen(location: UserLocation | null, query: ExplorerQuery): void {
  if (!serverCanAnswer(query)) return;
  const url = explorerScreenUrl(location, query);
  if (!answers.has(url)) fetchScreen(url).catch(() => {});
}

export interface ExplorerScreenState {
  /**
   * The cards to show: the server's answer for this view, or while that is on
   * its way, the last answer that was on screen.
   */
  data: FirstScreen | null;
  /**
   * `data` is not this view's answer: that one has been asked for, or waits
   * on the reader's location.
   */
  pending: boolean;
  /**
   * While pending, what `data` answers instead. `place`: the same view from
   * somewhere else, which reads the same and can stand as it is. `page`:
   * another page of the same list, so its counts still hold. `list`: a
   * different search or filter, whose counts say nothing about this one.
   */
  behind: 'place' | 'page' | 'list' | null;
  /** The request failed; the explorer falls back to the full dataset. */
  failed: boolean;
  /**
   * While pending: the server has been asked for this view. False while the
   * explorer is still waiting to learn where the reader is.
   */
  asked: boolean;
}

/** What is on screen: an answer, and the view (place aside) and list it answers. */
interface Shown {
  url: string | null;
  view: string;
  list: string;
  data: FirstScreen;
}

/** A view with the place left out of it. */
const viewOf = (query: ExplorerQuery) => explorerScreenUrl(null, query);
const OPENING_VIEW = viewOf(OPENING);

/**
 * One page of the explorer, answered by the server for this reader (see
 * `src/lib/explorerQuery.ts`). `query` is null once the full dataset is in
 * the browser and the explorer answers for itself, and for a view the server
 * does not answer.
 *
 * `initial` is the first screen the page itself was rendered with. It answers
 * the opening view for its own place without a request, on the server and in
 * the browser, and stays on screen while a different place's answer is on its
 * way.
 */
export function useExplorerScreen(
  location: UserLocation | null,
  locationLoading: boolean,
  query: ExplorerQuery | null,
  initial?: ExplorerInitial
): ExplorerScreenState {
  const initialUrl = initial ? explorerScreenUrl(initial.location, OPENING) : null;
  // Kept for the visit like any fetched answer. Not on the server, where this
  // module outlives the request.
  if (initial && initialUrl && typeof window !== 'undefined' && !answers.has(initialUrl)) {
    keep(initialUrl, initial.screen);
  }

  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!locationLoading) return;
    const timer = window.setTimeout(() => setWaited(true), LOCATION_GRACE_MS);
    return () => window.clearTimeout(timer);
  }, [locationLoading]);

  // Ask once the location is settled, or the grace period is over. A search
  // or filter is the reader's own doing and does not wait for it.
  const settled = !locationLoading || waited || (query !== null && !isOpeningView(query));
  const url = query && settled ? explorerScreenUrl(location, query) : null;
  const [result, setResult] = useState<{ url: string; data: FirstScreen | null; failed: boolean } | null>(null);

  // A change to the search box alone is a keystroke: wait for the pause.
  const search = query?.search ?? '';
  const lastSearch = useRef(search);
  useEffect(() => {
    const typing = lastSearch.current !== search;
    lastSearch.current = search;
    if (!url || answers.has(url)) return;
    let cancelled = false;
    const ask = () =>
      fetchScreen(url).then(
        (data) => {
          if (!cancelled) setResult({ url, data, failed: false });
        },
        () => {
          if (!cancelled) setResult({ url, data: null, failed: true });
        }
      );
    const timer = typing ? window.setTimeout(ask, TYPING_PAUSE_MS) : (ask(), undefined);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [url, search]);

  const known = url ? answers.get(url) ?? (initial && url === initialUrl ? initial.screen : undefined) : undefined;
  const view = query ? viewOf(query) : null;
  const list = query ? viewOf({ ...query, page: 1 }) : null;

  // What was last on screen, to keep there while the next answer is fetched.
  const [shown, setShown] = useState<Shown | null>(
    initial ? { url: initialUrl, view: OPENING_VIEW, list: OPENING_VIEW, data: initial.screen } : null
  );
  const arrived = known ?? (result?.url === url ? result?.data ?? null : null);
  if (arrived && view && list && shown?.data !== arrived) setShown({ url, view, list, data: arrived });

  // Still this view's answer when the kept copies have moved on without it.
  const current = arrived ?? (url && shown?.url === url ? shown.data : null);
  if (current) return { data: current, pending: false, behind: null, failed: false, asked: false };
  if (!query) return { data: shown?.data ?? null, pending: false, behind: null, failed: false, asked: false };
  if (result?.url === url && result.failed) {
    return { data: shown?.data ?? null, pending: false, behind: null, failed: true, asked: false };
  }
  const behind = !shown ? null : shown.view === view ? 'place' : shown.list === list ? 'page' : 'list';
  return { data: shown?.data ?? null, pending: true, behind, failed: false, asked: url !== null };
}
