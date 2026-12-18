'use server';

import { getSessionUser } from '@/lib/organizer';
import { addressMatches, canadianAddress, type AddressMatch } from '@/lib/addressPin';

export async function locateAddress(address: string): Promise<AddressMatch[] | null> {
  if (typeof address !== 'string' || address.length > 400 || address.trim().length < 5) return [];
  if (!(await getSessionUser())?.emailVerified) return null;
  const canada = canadianAddress(address);
  const url = canada
    ? new URL('https://www.geolocator.api.geo.ca/geolocation/en/locate')
    : new URL('https://geocoding.geo.census.gov/geocoder/locations/onelineaddress');
  url.search = new URLSearchParams(canada
    ? { q: address }
    : { address, benchmark: 'Public_AR_Current', format: 'json' }).toString();
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(7000), cache: 'no-store' });
    return response.ok ? addressMatches(await response.json(), canada) : null;
  } catch {
    return null;
  }
}
