import tzLookup from '@photostructure/tz-lookup';
import { stateAbbreviation } from './geo.ts';
import { dayIn, usToday } from './offeringDays.ts';

interface MarketLocation {
  location?: { lat: number; lon: number };
  first_party?: { operations?: { timezone?: { value: string } } };
  state?: string;
  country_code?: string;
}

// Use a state only where a missing pin doesn't force us to choose between zones.
const stateZones = new Map([
  ['America/Los_Angeles', 'CA WA'],
  ['America/Denver', 'CO MT NM UT WY'],
  ['America/Chicago', 'AL AR IA IL LA MN MO MS OK WI'],
  ['America/New_York', 'CT DC DE GA MA MD ME NC NH NJ NY OH PA RI SC VA VT WV'],
  ['Pacific/Honolulu', 'HI'], ['America/Puerto_Rico', 'PR'],
  ['Pacific/Guam', 'GU'], ['America/St_Thomas', 'VI'],
].flatMap(([zone, states]) => states.split(' ').map(state => [state, zone] as const)));

function usable(zone?: string) {
  if (!zone || !/^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)*$/.test(zone)) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch { return false; }
}

/** Server only. Prefer verified operations metadata, then use an offline coordinate lookup. */
export function marketTimezone(market: MarketLocation): string | undefined {
  const verified = market.first_party?.operations?.timezone?.value;
  if (usable(verified)) return verified;
  const pin = market.location;
  if (pin && Number.isFinite(pin.lat) && Number.isFinite(pin.lon) &&
    Math.abs(pin.lat) <= 90 && Math.abs(pin.lon) <= 180 && (pin.lat !== 0 || pin.lon !== 0)) {
    const zone = tzLookup(pin.lat, pin.lon);
    if (!zone.startsWith('Etc/GMT') && usable(zone)) return zone;
  }
  if (market.country_code && market.country_code !== 'US') return undefined;
  return stateZones.get(stateAbbreviation(market.state) ?? '');
}

/** Historical US-wide bounds are kept for legacy records with no usable location. */
export function marketToday(market: MarketLocation, now = new Date()) {
  const zone = marketTimezone(market);
  if (!zone) return usToday(now);
  const day = dayIn(zone, now);
  return { from: day, to: day };
}
