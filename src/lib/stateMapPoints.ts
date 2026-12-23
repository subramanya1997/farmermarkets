/** One dot as `/api/states/{state}/map-points` sends it: slug, name, city, lat, lon. */
export type StateMapPointRow = [slug: string, name: string, city: string, lat: number, lon: number];

/** Where a state hub's map reads its dots from. */
export function stateMapPointsUrl(stateSlug: string): string {
  return `/api/states/${encodeURIComponent(stateSlug)}/map-points`;
}

/** The rows of a response, or null when it is not a list of dots. */
export function readStateMapPoints(body: unknown): { slug: string; name: string; city: string; lat: number; lon: number }[] | null {
  if (!Array.isArray(body)) return null;
  const places = [];
  for (const row of body) {
    if (!Array.isArray(row)) return null;
    const [slug, name, city, lat, lon] = row as unknown[];
    if (typeof slug !== 'string' || typeof name !== 'string' || typeof lat !== 'number' || typeof lon !== 'number') return null;
    places.push({ slug, name, city: typeof city === 'string' ? city : '', lat, lon });
  }
  return places;
}
