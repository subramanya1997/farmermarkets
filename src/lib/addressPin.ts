import { z } from 'zod';

export const pinSchema = z.object({
  lat: z.number().min(-85.051129).max(85.051129),
  lon: z.number().min(-180).max(180),
}).refine(({ lat, lon }) => lat !== 0 || lon !== 0, 'Choose a location on the map');

export type Pin = z.infer<typeof pinSchema>;
export type AddressMatch = { label: string; pin: Pin };

/** The market dataset mixes complete mailing addresses and standalone street lines. */
export function lookupAddress(street: string, locality?: string, region?: string, postal?: string): string {
  let line = street.trim().replace(/,?\s+(?:USA|United States(?: of America)?|Canada)$/i, '');
  if (!line) return '';
  const full = /,.*,/i.test(line) || /,.*\b\d{5}(-\d{4})?$/.test(line);
  if (!full) {
    for (const part of [locality, region]) {
      const value = part?.trim();
      if (value && !line.toLowerCase().endsWith(value.toLowerCase())) line += ', ' + value;
    }
  }
  if (postal?.trim() && !line.toLowerCase().includes(postal.trim().toLowerCase()) && !/\d{5}(-\d{4})?$/.test(line)) line += ' ' + postal.trim();
  return line;
}

export function canadianAddress(address: string) {
  return /\b(?:Canada|Ontario|Quebec|Québec|British Columbia|Alberta|Manitoba|Saskatchewan|Nova Scotia|New Brunswick|Newfoundland and Labrador|Prince Edward Island|Yukon|Northwest Territories|Nunavut|AB|BC|MB|NB|NL|NS|NT|NU|ON|PE|QC|SK|YT)\s*(?:,?\s*[a-z]\d[a-z]\s?\d[a-z]\d)?$|\b[a-z]\d[a-z]\s?\d[a-z]\d$/i.test(address);
}

const census = z.object({ result: z.object({ addressMatches: z.array(z.object({
  matchedAddress: z.string(), coordinates: z.object({ x: z.number(), y: z.number() }),
})) }) });
const canada = z.array(z.object({
  title: z.string(), type: z.string(), geometry: z.object({ type: z.string(), coordinates: z.array(z.number()) }),
}));

/** Never use a geographic area (city, ZIP, province) as an entrance. */
export function addressMatches(response: unknown, isCanada: boolean): AddressMatch[] {
  const hits = isCanada
    ? (canada.safeParse(response).data ?? [])
        .filter((row) => row.type.endsWith('.Street') && row.geometry.type === 'Point' && /^\d/.test(row.title))
        .map((row) => ({ label: row.title, lat: row.geometry.coordinates[1], lon: row.geometry.coordinates[0] }))
    : (census.safeParse(response).data?.result.addressMatches ?? [])
        .map((row) => ({ label: row.matchedAddress, lat: row.coordinates.y, lon: row.coordinates.x }));
  return hits.flatMap((hit) => {
    const parsed = pinSchema.safeParse({ lat: hit.lat, lon: hit.lon });
    return parsed.success ? [{ label: hit.label, pin: parsed.data }] : [];
  }).slice(0, 4);
}

/** A single street match can seed the pin. Use a ZIP to disambiguate
 * multiple matches, otherwise leave placement to the person editing. */
export function startingPin(address: string, matches: AddressMatch[]): Pin | undefined {
  if (matches.length <= 1) return matches[0]?.pin;
  const zip = (value: string) => value.match(/\b(\d{5})(?:-\d{4})?\s*$/)?.[1];
  const entered = zip(address);
  const candidates = entered ? matches.filter((match) => zip(match.label) === entered) : matches;
  const first = candidates[0]?.pin;
  return first && candidates.every(({ pin }) => pin.lat === first.lat && pin.lon === first.lon) ? first : undefined;
}
