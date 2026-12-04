import { DIRECTORY_PRODUCT_CODES, type DirectoryProductCode } from './directoryVendorRules';
import type { VendorSearchOptions, VendorSort } from './directoryVendors';

const num = (value: string | null, min: number, max: number): number | undefined => {
  if (value === null || value.trim() === '') return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n >= min && n <= max ? n : undefined;
};

/** Search options from a query string; anything malformed is simply left out. */
export function vendorSearchOptions(params: URLSearchParams): VendorSearchOptions {
  const lat = num(params.get('lat'), -90, 90);
  const lon = num(params.get('lon'), -180, 180);
  const box = (params.get('bbox') ?? '').split(',').map(Number);
  const bbox =
    box.length === 4 && box.every(Number.isFinite) && box[0] < box[2] && box[1] < box[3] && Math.abs(box[1]) <= 90 && Math.abs(box[3]) <= 90
      ? (box as [number, number, number, number])
      : undefined;
  const known = new Set<string>(DIRECTORY_PRODUCT_CODES);
  const codes = (params.get('codes') ?? '').split(',').filter((code): code is DirectoryProductCode => known.has(code));
  const sort = params.get('sort');
  return {
    q: (params.get('q') ?? '').slice(0, 80),
    ...(lat !== undefined && lon !== undefined ? { lat, lon } : {}),
    ...(bbox ? { bbox } : {}),
    ...(codes.length ? { codes } : {}),
    ...(params.get('organic') === '1' ? { organic: true } : {}),
    sort: (sort === 'distance' || sort === 'name' ? sort : 'recommended') as VendorSort,
    offset: num(params.get('offset'), 0, 20_000) ?? 0,
    limit: num(params.get('limit'), 1, 60),
  };
}
