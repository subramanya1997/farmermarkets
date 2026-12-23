'use client';

import { useEffect, useState } from 'react';
import type { FirstScreen } from '@/lib/exploreFirstScreen';
import { firstScreenUrl } from '@/lib/exploreBootstrap';
import type { UserLocation } from '@/hooks/useGeolocation';

/**
 * How long to wait for the reader's location before showing the first screen
 * without one. With the edge's hint (src/lib/geoHint.ts) or a recent lookup
 * the location is known at once and this never runs.
 */
const LOCATION_GRACE_MS = 1000;

// Answers by URL, kept for the visit: returning to the explorer paints at once.
const answers = new Map<string, FirstScreen>();
const requests = new Map<string, Promise<FirstScreen>>();

async function requestFirstScreen(url: string): Promise<FirstScreen> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} returned ${response.status}`);
  return (await response.json()) as FirstScreen;
}

function fetchFirstScreen(url: string): Promise<FirstScreen> {
  let request = requests.get(url);
  if (!request) {
    // The page may have asked already, while this code was still downloading
    // (src/lib/exploreBootstrap.ts). Used once; a failure there is retried here.
    const early = window.__fmFirstScreen;
    window.__fmFirstScreen = undefined;
    const pending =
      early?.url === url
        ? (early.promise as Promise<FirstScreen>).catch(() => requestFirstScreen(url))
        : requestFirstScreen(url);
    request = pending.then((answer) => {
      answers.set(url, answer);
      return answer;
    });
    request.catch(() => requests.delete(url));
    requests.set(url, request);
  }
  return request;
}

export interface FirstScreenState {
  /** The latest first screen to arrive, possibly the one without a location while the local one loads. */
  data: FirstScreen | null;
  /** The request failed; the explorer falls back to the full dataset. */
  failed: boolean;
}

/**
 * Page one of the explorer, ranked by the server for this reader (see
 * `src/lib/exploreFirstScreen.ts`). `enabled` is false once the full dataset
 * is in the browser and the explorer ranks for itself.
 */
export function useFirstScreen(
  location: UserLocation | null,
  locationLoading: boolean,
  enabled: boolean
): FirstScreenState {
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!locationLoading) return;
    const timer = window.setTimeout(() => setWaited(true), LOCATION_GRACE_MS);
    return () => window.clearTimeout(timer);
  }, [locationLoading]);

  // Ask once the location is settled, or the grace period is over.
  const url = enabled && (!locationLoading || waited) ? firstScreenUrl(location) : null;
  const [result, setResult] = useState<{ url: string; data: FirstScreen | null; failed: boolean } | null>(null);

  useEffect(() => {
    if (!url || answers.has(url)) return;
    let cancelled = false;
    fetchFirstScreen(url).then(
      (data) => {
        if (!cancelled) setResult({ url, data, failed: false });
      },
      () => {
        if (!cancelled) setResult({ url, data: null, failed: true });
      }
    );
    return () => {
      cancelled = true;
    };
  }, [url]);

  const known = url ? answers.get(url) : undefined;
  if (known) return { data: known, failed: false };
  // The local answer is on its way: keep showing the one without a location.
  return { data: result?.data ?? null, failed: result?.url === url && result.failed };
}
