/**
 * The reader's approximate location, handed from the edge to the browser.
 *
 * Vercel already knows roughly where a request comes from and says so in
 * `x-vercel-ip-*` headers. `src/proxy.ts` copies that into a small cookie on
 * page responses, and the browser reads it the moment it needs "markets near
 * me", so the explorer no longer waits on a third-party IP lookup before it
 * can ask for anything. The same kind of city-level guess the site already
 * made from the browser (and kept in localStorage); nothing more precise is
 * stored, and it is never sent to analytics as coordinates.
 *
 * Off Vercel there are no such headers and no cookie; `useGeolocation` then
 * falls back to the lookup it has always used.
 *
 * No imports: the proxy and the browser both load this file.
 */

export const GEO_HINT_COOKIE = 'fm_geo';

export interface GeoHint {
  lat: number;
  lon: number;
  city?: string;
  /** ISO 3166-2 subdivision code without the country, e.g. `TX`. */
  region?: string;
  /** ISO 3166-1 alpha-2 country code, e.g. `US`. */
  country?: string;
}

interface HeaderReader {
  get(name: string): string | null;
}

const round2 = (value: number) => Math.round(value * 100) / 100;

function validPoint(lat: number, lon: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lon) <= 180 &&
    // 0,0 is what a failed lookup looks like, not a place with markets.
    !(lat === 0 && lon === 0)
  );
}

/** Text safe to put between the cookie's `|` separators. */
function field(value: string | null | undefined, maxLength: number): string {
  if (!value) return '';
  let text = value;
  try {
    // Vercel URL-encodes the city ("S%C3%A3o%20Paulo").
    text = decodeURIComponent(value);
  } catch {
    // Keep the raw text.
  }
  return text.replace(/[|;\r\n]/g, ' ').trim().slice(0, maxLength);
}

/** The edge's guess for this request, or null when the platform sent none. */
export function geoHintFromHeaders(headers: HeaderReader): GeoHint | null {
  const latHeader = headers.get('x-vercel-ip-latitude');
  const lonHeader = headers.get('x-vercel-ip-longitude');
  if (!latHeader || !lonHeader) return null;
  const lat = round2(Number(latHeader));
  const lon = round2(Number(lonHeader));
  if (!validPoint(lat, lon)) return null;
  const city = field(headers.get('x-vercel-ip-city'), 80);
  const region = field(headers.get('x-vercel-ip-country-region'), 8);
  const country = field(headers.get('x-vercel-ip-country'), 2).toUpperCase();
  return {
    lat,
    lon,
    ...(city ? { city } : {}),
    ...(region ? { region } : {}),
    ...(country ? { country } : {}),
  };
}

/** `30.27|-97.74|Austin|TX|US` */
export function encodeGeoHint(hint: GeoHint): string {
  return [hint.lat, hint.lon, hint.city ?? '', hint.region ?? '', hint.country ?? ''].join('|');
}

export function parseGeoHint(value: string | null | undefined): GeoHint | null {
  if (!value) return null;
  const [latText, lonText, city, region, country] = value.split('|');
  if (!latText || !lonText) return null;
  const lat = Number(latText);
  const lon = Number(lonText);
  if (!validPoint(lat, lon)) return null;
  return {
    lat: round2(lat),
    lon: round2(lon),
    ...(city ? { city } : {}),
    ...(region ? { region } : {}),
    ...(country ? { country } : {}),
  };
}

/** The hint out of a `document.cookie` string. */
export function geoHintFromCookieString(cookies: string | null | undefined): GeoHint | null {
  if (!cookies) return null;
  for (const part of cookies.split(';')) {
    const separator = part.indexOf('=');
    if (separator === -1 || part.slice(0, separator).trim() !== GEO_HINT_COOKIE) continue;
    try {
      return parseGeoHint(decodeURIComponent(part.slice(separator + 1).trim()));
    } catch {
      return null;
    }
  }
  return null;
}

const US_STATES: Record<string, string> = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado',
  CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia',
  HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas',
  KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts',
  MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana',
  NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico',
  NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma',
  OR: 'Oregon', PA: 'Pennsylvania', PR: 'Puerto Rico', RI: 'Rhode Island', SC: 'South Carolina',
  SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia',
  WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
};

/**
 * The region as the site prints it ("Near Austin, Texas"). United States
 * codes are spelled out. Elsewhere a bare subdivision code ("ENG") would only
 * confuse, so there is none and the place reads as the city alone.
 */
export function regionName(hint: Pick<GeoHint, 'region' | 'country'>): string | undefined {
  if (!hint.region) return undefined;
  if (hint.country === 'US') return US_STATES[hint.region.toUpperCase()] ?? hint.region;
  return undefined;
}

/** "United States" for `US`, in English like the rest of the site; undefined when unknown. */
export function countryName(code: string | undefined): string | undefined {
  if (!code) return undefined;
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) ?? undefined;
  } catch {
    return undefined;
  }
}
