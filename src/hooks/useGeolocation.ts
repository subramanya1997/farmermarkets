'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { geoHintFromCookieString, placeFromHint } from '@/lib/geoHint';

export interface UserLocation {
  lat: number;
  lon: number;
  city?: string;
  state?: string;
  country?: string;
}

interface GeolocationState {
  location: UserLocation | null;
  loading: boolean;
  error: Error | null;
  /**
   * The page was drawn for no place in particular and the browser has not
   * said yet whether it knows one: not loading, and not an answer either.
   * Only for the first moment of a visit.
   */
  unchecked?: true;
}

const CACHE_KEY = 'user_location';
const CACHE_TIMESTAMP_KEY = 'user_location_timestamp';
const CACHE_MS = 60 * 60 * 1000;

/** Two decimals, about a kilometre: all an IP lookup is good for, and what the APIs are asked with. */
const round2 = (value: number) => Math.round(value * 100) / 100;

function validLocation(value: unknown): value is UserLocation {
  if (!value || typeof value !== 'object') return false;
  const { lat, lon } = value as UserLocation;
  return typeof lat === 'number' && typeof lon === 'number' && Number.isFinite(lat) && Number.isFinite(lon);
}

/**
 * A location the browser already holds, with no network: the hint the edge
 * left in a cookie (src/lib/geoHint.ts), else a lookup from the last hour.
 */
function knownLocation(): UserLocation | null {
  const hint = geoHintFromCookieString(document.cookie);
  if (hint) return placeFromHint(hint);

  try {
    const cached = localStorage.getItem(CACHE_KEY);
    const timestamp = localStorage.getItem(CACHE_TIMESTAMP_KEY);
    if (cached && timestamp && Date.now() - parseInt(timestamp, 10) < CACHE_MS) {
      const location: unknown = JSON.parse(cached);
      if (validLocation(location)) return { ...location, lat: round2(location.lat), lon: round2(location.lon) };
    }
  } catch {
    // Storage blocked or the entry is not JSON: look it up again.
  }
  return null;
}

/** Ask the IP lookup service. Free tier, no key, no permission prompt. */
async function lookUpLocation(): Promise<UserLocation> {
  const response = await fetch('https://ipapi.co/json/', {
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) {
    throw new Error('Failed to fetch location');
  }
  const data = await response.json();
  const location: UserLocation = {
    lat: round2(Number(data.latitude)),
    lon: round2(Number(data.longitude)),
    city: data.city,
    state: data.region,
    country: data.country_name,
  };
  if (!validLocation(location)) throw new Error('Location lookup returned no coordinates');
  return location;
}

// One answer for the whole visit, shared by every component that asks and
// kept across in-app navigations, so going back to the explorer never looks
// the reader up again.
const SERVER_STATE: GeolocationState = { location: null, loading: true, error: null };
let state: GeolocationState | null = null;
let lookupStarted = false;
const listeners = new Set<() => void>();

function publish(next: GeolocationState) {
  state = next;
  for (const listener of listeners) listener();
}

/**
 * `served` is the state a page was rendered with, when it was rendered for a
 * place. The visit starts from it, so what the browser draws first is what
 * the server drew.
 */
function snapshot(served?: GeolocationState): GeolocationState {
  if (!state) {
    if (served?.location) {
      state = served;
    } else {
      const known = knownLocation();
      state = known ? { location: known, loading: false, error: null } : SERVER_STATE;
    }
  }
  return state;
}

/**
 * `served` as for `snapshot`. React subscribes before it first reads the
 * browser's state on a page it is hydrating, so the place a page was rendered
 * for has to be taken up here, or a reader whose cookies are off would be
 * looked up again and shown another list in the meantime.
 */
function subscribe(listener: () => void, served?: GeolocationState): () => void {
  listeners.add(listener);
  if (!lookupStarted && snapshot(served).loading) {
    lookupStarted = true;
    lookUpLocation()
      .then((location) => {
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify(location));
          localStorage.setItem(CACHE_TIMESTAMP_KEY, Date.now().toString());
        } catch {
          // The location still serves this visit.
        }
        publish({ location, loading: false, error: null });
      })
      .catch((error) => {
        console.error('Error fetching location:', error);
        publish({
          location: null,
          loading: false,
          error: error instanceof Error ? error : new Error('Unknown error'),
        });
      });
  }
  return () => {
    listeners.delete(listener);
  };
}

/**
 * The reader's approximate location, from their IP address. No permission
 * prompt. Known at once when the edge sent a hint or a lookup was made in the
 * last hour; otherwise `loading` until the lookup answers.
 *
 * Server rendering and hydration see `loading`, then the browser's answer.
 * A page that was itself rendered for a place (or knowingly for none) passes
 * it as `served`: the server and the first paint in the browser then agree on
 * it, and a place it names is where the visit starts.
 */
export function useGeolocation(served?: { location: UserLocation | null }): GeolocationState {
  const servedLocation = served ? served.location : undefined;
  const servedState = useMemo<GeolocationState>(
    () =>
      servedLocation === undefined
        ? SERVER_STATE
        : servedLocation
        ? { location: servedLocation, loading: false, error: null }
        : { location: null, loading: false, error: null, unchecked: true },
    [servedLocation]
  );
  const subscribeServed = useCallback((listener: () => void) => subscribe(listener, servedState), [servedState]);
  return useSyncExternalStore(subscribeServed, () => snapshot(servedState), () => servedState);
}
