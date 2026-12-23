'use client';

import { useSyncExternalStore } from 'react';
import { countryName, geoHintFromCookieString, regionName } from '@/lib/geoHint';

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
  if (hint) {
    return {
      lat: hint.lat,
      lon: hint.lon,
      city: hint.city,
      state: regionName(hint),
      country: countryName(hint.country),
    };
  }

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

function snapshot(): GeolocationState {
  if (!state) {
    const known = knownLocation();
    state = known ? { location: known, loading: false, error: null } : SERVER_STATE;
  }
  return state;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!lookupStarted && snapshot().loading) {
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
 */
export function useGeolocation(): GeolocationState {
  return useSyncExternalStore(subscribe, snapshot, () => SERVER_STATE);
}
