/**
 * Places markets added at runtime (the listing bot's `bot_markets`) into the
 * committed geo index, so they show on their city and state pages, in the
 * sitemap and in the breadcrumb without a data rebuild.
 *
 * Pure, so it is unit-tested (geoOverlay.test.ts). The rules:
 *  - The state must already be in the index (matched by name or code, in the
 *    market's country first). A market in an unknown state is left out; its
 *    own page still works.
 *  - A city already in the index gains the market. City pages are prerendered
 *    from the committed index and unknown cities are not served, so a market
 *    in a new city is listed on its state page (`uncategorized_slugs`) until
 *    the next data build gives the city a page.
 *  - A slug the index already holds is never placed twice.
 */
import type { GeoIndex, GeoState } from './geoIndex';

export interface AddedPlacement {
  slug: string;
  city?: string | null;
  state?: string | null;
  countryCode?: string | null;
}

function normalized(value: string | null | undefined): string {
  return (value ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function findState(states: GeoState[], added: AddedPlacement): number {
  const wanted = normalized(added.state);
  if (!wanted) return -1;
  const matches = (state: GeoState) => normalized(state.name) === wanted || (state.code !== null && state.code.toLowerCase() === wanted);
  const country = (added.countryCode ?? '').toUpperCase();
  const inCountry = country ? states.findIndex((state) => state.country_code === country && matches(state)) : -1;
  return inCountry >= 0 ? inCountry : states.findIndex(matches);
}

/** The index with `added` placed. Returns `base` itself when nothing changes; never mutates it. */
export function placeAddedMarkets(base: GeoIndex, added: readonly AddedPlacement[]): GeoIndex {
  if (added.length === 0) return base;

  const placed = new Set<string>(base.unresolved);
  for (const state of base.states) {
    for (const city of state.cities) for (const slug of city.market_slugs) placed.add(slug);
    for (const slug of state.uncategorized_slugs) placed.add(slug);
  }

  const states = [...base.states];
  const copied = new Set<number>();
  let count = 0;
  for (const market of added) {
    if (!market.slug || placed.has(market.slug)) continue;
    const at = findState(states, market);
    if (at < 0) continue;
    if (!copied.has(at)) {
      states[at] = { ...states[at], cities: [...states[at].cities], uncategorized_slugs: [...states[at].uncategorized_slugs] };
      copied.add(at);
    }
    const state = states[at];
    const cityName = normalized(market.city);
    const cityAt = cityName ? state.cities.findIndex((city) => normalized(city.name) === cityName) : -1;
    if (cityAt >= 0) {
      const city = state.cities[cityAt];
      state.cities[cityAt] = { ...city, market_count: city.market_count + 1, market_slugs: [...city.market_slugs, market.slug].sort() };
    } else {
      state.uncategorized_slugs = [...state.uncategorized_slugs, market.slug].sort();
    }
    state.market_count += 1;
    placed.add(market.slug);
    count += 1;
  }

  return count === 0 ? base : { ...base, market_count: base.market_count + count, states };
}
