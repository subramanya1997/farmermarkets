/**
 * Directory vendors: imported listings with a public, unclaimed page at
 * /vendors/<slug> (table `directory_vendors`, rules in directoryVendorRules.ts).
 *
 * There are tens of thousands of them, so nothing here loads the whole table
 * at request time: a page reads one row by slug, a market page asks for the
 * few listings inside a small box around it, and the sitemap pages through
 * the indexable ones. Only `next build`, which renders every market page in
 * one process, loads the coordinates once and answers from memory.
 */

import 'server-only';
import { cache } from 'react';
import { and, asc, count, eq, gte, isNull, lte, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { directoryVendors } from '@/db/schema';
import { haversineKm, provinceAbbreviation, provinceFullName, stateAbbreviation, stateFullName, toSlug } from './geo';
import { MONTHS } from './directoryVendorRules';
import type {
  DirectoryFarm,
  DirectoryPhoto,
  DirectoryProduct,
  DirectoryProductCode,
  DirectorySocialProfile,
} from './directoryVendorRules';

export interface DirectoryVendor {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  vendorType: string | null;
  yearEstablished: number | null;
  city: string | null;
  state: string | null;
  country: string | null;
  zip: string | null;
  lat: number | null;
  lon: number | null;
  website: string | null;
  socialProfiles: DirectorySocialProfile[];
  products: DirectoryProduct[];
  productCodes: DirectoryProductCode[];
  farm: DirectoryFarm;
  photos: DirectoryPhoto[];
  indexable: boolean;
  claimedVendorId: string | null;
  /** YYYY-MM-DD of the last change, for the sitemap. */
  updatedAt: string;
}

export interface NearbyDirectoryVendor {
  slug: string;
  name: string;
  place: string;
  vendorType: string | null;
  productCodes: DirectoryProductCode[];
  cover: DirectoryPhoto | null;
  distanceKm: number;
}

const SLUG = /^[a-z0-9-]{1,80}$/;
const isBuild = () => process.env.NEXT_PHASE === 'phase-production-build';

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function toVendor(row: typeof directoryVendors.$inferSelect): DirectoryVendor {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    vendorType: row.vendorType,
    yearEstablished: row.yearEstablished,
    city: row.city,
    state: row.state,
    country: row.country,
    zip: row.zip,
    lat: row.lat,
    lon: row.lon,
    website: row.website,
    socialProfiles: asArray<DirectorySocialProfile>(row.socialProfiles),
    products: asArray<DirectoryProduct>(row.products),
    productCodes: asArray<DirectoryProductCode>(row.productCodes),
    farm: (row.farm && typeof row.farm === 'object' ? row.farm : {}) as DirectoryFarm,
    photos: asArray<DirectoryPhoto>(row.photos),
    indexable: row.indexable,
    claimedVendorId: row.claimedVendorId,
    updatedAt: row.updatedAt.toISOString().slice(0, 10),
  };
}

/** One listing by slug, or null when unknown, taken down, or the database is unreachable. */
export const getDirectoryVendorBySlug = cache(async (slug: string): Promise<DirectoryVendor | null> => {
  if (!SLUG.test(slug)) return null;
  try {
    const rows = await getDb()
      .select()
      .from(directoryVendors)
      .where(and(eq(directoryVendors.slug, slug), isNull(directoryVendors.hiddenAt)))
      .limit(1);
    return rows[0] ? toVendor(rows[0]) : null;
  } catch (error) {
    console.error('Could not load directory vendor:', error);
    return null;
  }
});

/* --------------------------- near a market --------------------------- */

/** How far "near this market" reaches. ~15 miles. */
export const NEARBY_VENDOR_KM = 25;
const KM_PER_LAT_DEGREE = 111.32;

interface GeoRow {
  slug: string;
  name: string;
  city: string | null;
  state: string | null;
  vendorType: string | null;
  productCodes: unknown;
  photos: unknown;
  indexable: boolean;
  lat: number;
  lon: number;
}

const geoColumns = {
  slug: directoryVendors.slug,
  name: directoryVendors.name,
  city: directoryVendors.city,
  state: directoryVendors.state,
  vendorType: directoryVendors.vendorType,
  productCodes: directoryVendors.productCodes,
  photos: sql<unknown>`case when jsonb_array_length(${directoryVendors.photos}) > 0 then jsonb_build_array(${directoryVendors.photos}->0) else '[]'::jsonb end`,
  indexable: directoryVendors.indexable,
  lat: sql<number>`${directoryVendors.lat}`,
  lon: sql<number>`${directoryVendors.lon}`,
};

let buildGeo: Promise<GeoRow[]> | null = null;

/** Every located listing, once per build process. */
function allGeoRows(): Promise<GeoRow[]> {
  buildGeo ??= getDb()
    .select(geoColumns)
    .from(directoryVendors)
    .where(and(isNull(directoryVendors.hiddenAt), sql`${directoryVendors.lat} is not null`))
    .then((rows) => rows as GeoRow[])
    .catch((error) => {
      console.error('Could not load directory vendors during build:', error);
      return [];
    });
  return buildGeo;
}

function box(lat: number, lon: number, km: number) {
  const dLat = km / KM_PER_LAT_DEGREE;
  const dLon = km / (KM_PER_LAT_DEGREE * Math.max(0.1, Math.cos((lat * Math.PI) / 180)));
  return { minLat: lat - dLat, maxLat: lat + dLat, minLon: lon - dLon, maxLon: lon + dLon };
}

/**
 * Listings within NEARBY_VENDOR_KM of a point, richest first then nearest.
 * Says nothing about who sells at the market: it is only distance.
 */
export async function getNearbyDirectoryVendors(lat: number, lon: number, limit = 8): Promise<NearbyDirectoryVendor[]> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return [];
  const b = box(lat, lon, NEARBY_VENDOR_KM);
  let rows: GeoRow[];
  try {
    if (isBuild()) {
      rows = (await allGeoRows()).filter((r) => r.lat >= b.minLat && r.lat <= b.maxLat && r.lon >= b.minLon && r.lon <= b.maxLon);
    } else {
      rows = (await getDb()
        .select(geoColumns)
        .from(directoryVendors)
        .where(
          and(
            isNull(directoryVendors.hiddenAt),
            gte(directoryVendors.lat, b.minLat),
            lte(directoryVendors.lat, b.maxLat),
            gte(directoryVendors.lon, b.minLon),
            lte(directoryVendors.lon, b.maxLon),
          ),
        )
        .limit(400)) as GeoRow[];
    }
  } catch (error) {
    console.error('Could not load nearby directory vendors:', error);
    return [];
  }

  return rows
    .map((r) => {
      const cover = asArray<DirectoryPhoto>(r.photos)[0] ?? null;
      return {
        slug: r.slug,
        name: r.name,
        place: [r.city, r.state].filter(Boolean).join(', '),
        vendorType: r.vendorType,
        productCodes: asArray<DirectoryProductCode>(r.productCodes),
        cover,
        distanceKm: haversineKm(lat, lon, r.lat, r.lon),
        rank: (r.indexable ? 2 : 0) + (cover ? 1 : 0),
      };
    })
    .filter((r) => r.distanceKm <= NEARBY_VENDOR_KM)
    .sort((a, b) => b.rank - a.rank || a.distanceKm - b.distanceKm || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map((r) => ({ slug: r.slug, name: r.name, place: r.place, vendorType: r.vendorType, productCodes: r.productCodes, cover: r.cover, distanceKm: r.distanceKm }));
}

/* -------------------------- organizer desk -------------------------- */

export interface OutreachVendor extends NearbyDirectoryVendor {
  website: string | null;
  socialProfiles: DirectorySocialProfile[];
  claimed: boolean;
}

/** How far an organizer's "vendors near you" list reaches. ~30 miles. */
export const OUTREACH_VENDOR_KM = 50;

/**
 * Listings an organizer could invite: within OUTREACH_VENDOR_KM of the
 * market, reachable through a website or social profile, nearest first.
 */
export async function getOutreachVendors(lat: number, lon: number, limit = 40): Promise<OutreachVendor[]> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return [];
  const b = box(lat, lon, OUTREACH_VENDOR_KM);
  try {
    const rows = await getDb()
      .select({
        ...geoColumns,
        website: directoryVendors.website,
        socialProfiles: directoryVendors.socialProfiles,
        claimedVendorId: directoryVendors.claimedVendorId,
      })
      .from(directoryVendors)
      .where(
        and(
          isNull(directoryVendors.hiddenAt),
          gte(directoryVendors.lat, b.minLat),
          lte(directoryVendors.lat, b.maxLat),
          gte(directoryVendors.lon, b.minLon),
          lte(directoryVendors.lon, b.maxLon),
          sql`(${directoryVendors.website} is not null or jsonb_array_length(${directoryVendors.socialProfiles}) > 0)`,
        ),
      )
      .limit(1500);
    return rows
      .map((r) => ({
        slug: r.slug,
        name: r.name,
        place: [r.city, r.state].filter(Boolean).join(', '),
        vendorType: r.vendorType,
        productCodes: asArray<DirectoryProductCode>(r.productCodes),
        cover: asArray<DirectoryPhoto>(r.photos)[0] ?? null,
        distanceKm: haversineKm(lat, lon, r.lat as number, r.lon as number),
        website: r.website,
        socialProfiles: asArray<DirectorySocialProfile>(r.socialProfiles),
        claimed: Boolean(r.claimedVendorId),
      }))
      .filter((r) => r.distanceKm <= OUTREACH_VENDOR_KM)
      .sort((a, b) => a.distanceKm - b.distanceKm || a.name.localeCompare(b.name))
      .slice(0, limit);
  } catch (error) {
    console.error('Could not load outreach vendors:', error);
    return [];
  }
}

/* ------------------------------ sitemap ------------------------------ */

export interface DirectorySitemapEntry {
  slug: string;
  updatedAt: string;
  cover: string | null;
}

/** How many listings the sitemap lists. 0 when the database is unreachable. */
export async function countIndexableDirectoryVendors(): Promise<number> {
  try {
    const [row] = await getDb()
      .select({ n: count() })
      .from(directoryVendors)
      .where(and(eq(directoryVendors.indexable, true), isNull(directoryVendors.hiddenAt), isNull(directoryVendors.claimedVendorId)));
    return Number(row?.n ?? 0);
  } catch (error) {
    console.error('Could not count directory vendors:', error);
    return 0;
  }
}

/** One page of indexable listings in slug order. */
export async function getIndexableDirectoryVendors(offset: number, limit: number): Promise<DirectorySitemapEntry[]> {
  try {
    const rows = await getDb()
      .select({
        slug: directoryVendors.slug,
        updatedAt: directoryVendors.updatedAt,
        cover: sql<string | null>`${directoryVendors.photos}->0->>'url'`,
      })
      .from(directoryVendors)
      .where(and(eq(directoryVendors.indexable, true), isNull(directoryVendors.hiddenAt), isNull(directoryVendors.claimedVendorId)))
      .orderBy(asc(directoryVendors.slug))
      .offset(offset)
      .limit(limit);
    return rows.map((r) => ({ slug: r.slug, updatedAt: r.updatedAt.toISOString().slice(0, 10), cover: r.cover }));
  } catch (error) {
    console.error('Could not page directory vendors:', error);
    return [];
  }
}

/* ------------------------------ listings ------------------------------ */

/** What a vendor card on /vendors and the state lists shows. */
export interface VendorCardData {
  slug: string;
  name: string;
  place: string;
  vendorType: string | null;
  productCodes: DirectoryProductCode[];
  /** The first few product names, for the "sells" line. */
  productNames: string[];
  productCount: number;
  cover: DirectoryPhoto | null;
  photoCount: number;
  organic: boolean;
  isFarm: boolean;
  /** Things that grow (produce, fruit, flowers, plants) in season this month, not the all-year ones; up to three. */
  inSeason: string[];
}

export const VENDORS_PER_PAGE = 48;

/** Listed: not taken down, and not already moved to an owner's own page. */
const listed = () => and(isNull(directoryVendors.hiddenAt), isNull(directoryVendors.claimedVendorId));

/** This month as 'jan'..'dec'. Pages are cached for a day, so it is right to within a day. */
const thisMonth = () => MONTHS[new Date().getUTCMonth()];

const cardColumns = () => ({
  slug: directoryVendors.slug,
  name: directoryVendors.name,
  city: directoryVendors.city,
  state: directoryVendors.state,
  vendorType: directoryVendors.vendorType,
  productCodes: directoryVendors.productCodes,
  productNames: sql<unknown>`(select coalesce(jsonb_agg(p->'name'), '[]'::jsonb) from (select jsonb_array_elements(${directoryVendors.products}) p limit 4) s)`.as('product_names'),
  productCount: sql<number>`jsonb_array_length(${directoryVendors.products})`.as('product_count'),
  cover: sql<unknown>`${directoryVendors.photos}->0`.as('cover'),
  photoCount: sql<number>`jsonb_array_length(${directoryVendors.photos})`.as('photo_count'),
  farm: directoryVendors.farm,
  inSeason: sql<unknown>`(select coalesce(jsonb_agg(n), '[]'::jsonb) from (
      select p->'name' n from jsonb_array_elements(${directoryVendors.products}) p
       where jsonb_typeof(p->'months') = 'array'
         and jsonb_array_length(p->'months') < 12
         and p->>'category' ~* '(vegetable|herb|fruit|berr|flower|nursery|nut)'
         and exists (select 1 from jsonb_array_elements_text(p->'months') m where lower(m) = ${thisMonth()})
       limit 3) s)`.as('in_season'),
});

/** Richest first: photos, then a full listing, then the most products. */
const richness = sql`(case when jsonb_array_length(${directoryVendors.photos}) > 0 then 2 else 0 end) + (case when ${directoryVendors.indexable} then 1 else 0 end)`;

type CardRow = {
  slug: string;
  name: string;
  city: string | null;
  state: string | null;
  vendorType: string | null;
  productCodes: unknown;
  productNames: unknown;
  productCount: number;
  cover: unknown;
  photoCount: number;
  farm: unknown;
  inSeason: unknown;
};

function toCard(row: CardRow): VendorCardData {
  const farm = (row.farm && typeof row.farm === 'object' ? row.farm : {}) as DirectoryFarm;
  const cover = row.cover && typeof row.cover === 'object' && 'url' in row.cover ? (row.cover as DirectoryPhoto) : null;
  return {
    slug: row.slug,
    name: row.name,
    place: [row.city, row.state].filter(Boolean).join(', '),
    vendorType: row.vendorType,
    productCodes: asArray<DirectoryProductCode>(row.productCodes),
    productNames: asArray<unknown>(row.productNames).filter((n): n is string => typeof n === 'string'),
    productCount: Number(row.productCount) || 0,
    cover,
    photoCount: Number(row.photoCount) || 0,
    organic: Boolean(farm.certifiedOrganic || farm.organic),
    isFarm: Boolean(farm.isFarm),
    inSeason: asArray<unknown>(row.inSeason).filter((n): n is string => typeof n === 'string'),
  };
}

/**
 * A showcase for /vendors: full listings, those with photos first, at most
 * two per state so one big state does not fill the grid. Photos rank first
 * but are not required, so the grid stays full while photos are still being
 * copied.
 */
export async function getFeaturedDirectoryVendors(limit = 24): Promise<VendorCardData[]> {
  try {
    const ranked = getDb()
      .select({
        ...cardColumns(),
        richness: sql<number>`${richness}`.as('richness'),
        rank: sql<number>`row_number() over (partition by ${directoryVendors.state} order by ${richness} desc, jsonb_array_length(${directoryVendors.products}) desc, ${directoryVendors.slug})`.as('rank'),
      })
      .from(directoryVendors)
      .where(and(listed(), eq(directoryVendors.indexable, true)))
      .as('ranked');
    const rows = await getDb()
      .select()
      .from(ranked)
      .where(sql`${ranked.rank} <= 2`)
      .orderBy(sql`${ranked.richness} desc`, sql`${ranked.productCount} desc`, asc(ranked.slug))
      .limit(limit);
    return rows.map((row) => toCard(row as CardRow));
  } catch (error) {
    console.error('Could not load featured directory vendors:', error);
    return [];
  }
}

export interface DirectoryStateSummary {
  /** Two letter code as stored, e.g. "OR". */
  code: string;
  name: string;
  slug: string;
  href: string;
  count: number;
  countryCode: 'US' | 'CA';
}

export function directoryStatePath(stateSlug: string, page = 1): string {
  return page > 1 ? `/vendors/state/${stateSlug}/${page}` : `/vendors/state/${stateSlug}`;
}

/** Every US state and Canadian province with listed vendors, largest first. */
export const getDirectoryStateSummaries = cache(async (): Promise<DirectoryStateSummary[]> => {
  try {
    const rows = await getDb()
      .select({ state: directoryVendors.state, n: count() })
      .from(directoryVendors)
      .where(and(listed(), sql`${directoryVendors.state} is not null`))
      .groupBy(directoryVendors.state);
    const out: DirectoryStateSummary[] = [];
    for (const row of rows) {
      const code = (row.state ?? '').toUpperCase();
      const us = stateFullName(code);
      const name = us ?? provinceFullName(code);
      if (!name) continue;
      const slug = toSlug(name);
      out.push({ code, name, slug, href: directoryStatePath(slug), count: Number(row.n), countryCode: us ? 'US' : 'CA' });
    }
    return out.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  } catch (error) {
    console.error('Could not summarize directory vendor states:', error);
    return [];
  }
});

/** One page of a state's listings, richest first. */
export async function getDirectoryVendorsInState(code: string, page: number): Promise<VendorCardData[]> {
  try {
    const rows = await getDb()
      .select(cardColumns())
      .from(directoryVendors)
      .where(and(listed(), eq(directoryVendors.state, code)))
      .orderBy(sql`${richness} desc`, sql`jsonb_array_length(${directoryVendors.products}) desc`, asc(directoryVendors.slug))
      .offset((page - 1) * VENDORS_PER_PAGE)
      .limit(VENDORS_PER_PAGE);
    return rows.map((row) => toCard(row as CardRow));
  } catch (error) {
    console.error('Could not page directory vendors in a state:', error);
    return [];
  }
}

/** How many listings /vendors counts. */
export async function countListedDirectoryVendors(): Promise<number> {
  try {
    const [row] = await getDb().select({ n: count() }).from(directoryVendors).where(listed());
    return Number(row?.n ?? 0);
  } catch (error) {
    console.error('Could not count listed directory vendors:', error);
    return 0;
  }
}

/* ------------------------------- search ------------------------------- */

export type VendorSort = 'recommended' | 'distance' | 'name';

export interface VendorSearchOptions {
  q?: string;
  /** The reader's (approximate) position, for distance and "near you" ordering. */
  lat?: number;
  lon?: number;
  /** Only listings inside this box: west, south, east, north. */
  bbox?: [number, number, number, number];
  codes?: DirectoryProductCode[];
  organic?: boolean;
  sort?: VendorSort;
  offset?: number;
  limit?: number;
}

export interface VendorSearchHit extends VendorCardData {
  distanceKm: number | null;
}

export interface VendorSearchResult {
  total: number;
  /** Matches within NEAR_VENDOR_KM of the reader; 0 without a position. */
  near: number;
  vendors: VendorSearchHit[];
}

/** "Near Austin, TX: 236 vendors within 50 mi": the radius that line counts. */
export const NEAR_VENDOR_KM = 80;
const MAX_SEARCH_LIMIT = 60;

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/** The WHERE clause every search shares, and the squared-degree distance when a position is known. */
function searchParts(opts: VendorSearchOptions) {
  const where = [listed()];
  const q = (opts.q ?? '').trim().toLowerCase().slice(0, 80);
  // A whole query that is a state or province name ("oregon") means "in that state".
  const stateCode = q ? (stateAbbreviation(q) ?? provinceAbbreviation(q)) : undefined;
  const tokens = stateCode && q.length > 2 ? [] : q.split(/\s+/).filter(Boolean).slice(0, 6);
  if (stateCode && q.length > 2) where.push(eq(directoryVendors.state, stateCode));
  for (const token of tokens) {
    where.push(sql`${directoryVendors.searchText} like ${`%${token.replace(/[\\%_]/g, (c) => `\\${c}`)}%`}`);
  }
  if (opts.codes?.length) where.push(sql`${directoryVendors.productCodes} @> ${JSON.stringify(opts.codes)}::jsonb`);
  if (opts.organic) where.push(sql`(${directoryVendors.farm}->>'certifiedOrganic' = 'true' or ${directoryVendors.farm}->>'organic' = 'true')`);
  if (opts.bbox) {
    const [west, south, east, north] = opts.bbox;
    where.push(gte(directoryVendors.lat, south), lte(directoryVendors.lat, north), gte(directoryVendors.lon, west), lte(directoryVendors.lon, east));
  }
  const located = finite(opts.lat) && finite(opts.lon);
  const cos = located ? Math.max(0.1, Math.cos(((opts.lat as number) * Math.PI) / 180)) : 1;
  const d2 = located
    ? sql`(power(${directoryVendors.lat} - ${opts.lat}, 2) + power((${directoryVendors.lon} - ${opts.lon}) * ${cos}, 2))`
    : null;
  const nameMatch = tokens.length ? sql`(case when lower(${directoryVendors.name}) like ${`%${tokens.join(' ').replace(/[\\%_]/g, (c) => `\\${c}`)}%`} then 0 else 1 end)` : null;
  return { where: and(...where), d2, nameMatch, hasQuery: tokens.length > 0 };
}

/**
 * Search the listed vendors: words match the name, town, type and product
 * names; a position orders by distance; a box limits to a map view.
 */
export async function searchDirectoryVendors(opts: VendorSearchOptions): Promise<VendorSearchResult> {
  const { where, d2, nameMatch, hasQuery } = searchParts(opts);
  const limit = Math.min(MAX_SEARCH_LIMIT, Math.max(1, Math.floor(opts.limit ?? VENDORS_PER_PAGE)));
  const offset = Math.min(20_000, Math.max(0, Math.floor(opts.offset ?? 0)));
  const r2 = (NEAR_VENDOR_KM / KM_PER_LAT_DEGREE) ** 2;
  const products = sql`jsonb_array_length(${directoryVendors.products})`;

  const sort = opts.sort ?? 'recommended';
  const order =
    sort === 'name'
      ? [sql`lower(${directoryVendors.name})`, asc(directoryVendors.slug)]
      : sort === 'distance' && d2
        ? [sql`${d2} asc nulls last`, asc(directoryVendors.slug)]
        : d2 && hasQuery
          ? // Best match: the name first, then whatever is closest.
            [sql`${nameMatch}`, sql`${d2} asc nulls last`, asc(directoryVendors.slug)]
          : d2
            ? // The reader's area first, and inside it the fullest listings.
              [
                sql`(case when ${d2} <= ${r2} then 0 else 1 end)`,
                sql`(case when ${d2} <= ${r2} then -(${richness}) else 0 end)`,
                // Then the close band (about 15 miles) before the rest, fuller listings first in each.
                sql`(case when ${d2} <= ${r2 / 10} then 0 else 1 end)`,
                sql`(case when ${d2} <= ${r2} then -least(${products}, 8) else 0 end)`,
                sql`${d2} asc nulls last`,
                asc(directoryVendors.slug),
              ]
            : [...(nameMatch ? [sql`${nameMatch}`] : []), sql`${richness} desc`, sql`${products} desc`, asc(directoryVendors.slug)];

  const db = getDb();
  const [rows, counts] = await Promise.all([
    db
      .select({ ...cardColumns(), lat: directoryVendors.lat, lon: directoryVendors.lon })
      .from(directoryVendors)
      .where(where)
      .orderBy(...order)
      .offset(offset)
      .limit(limit),
    db
      .select({
        total: count(),
        near: d2 ? sql<number>`count(*) filter (where ${d2} <= ${r2})` : sql<number>`0`,
      })
      .from(directoryVendors)
      .where(where),
  ]);

  return {
    total: Number(counts[0]?.total ?? 0),
    near: Number(counts[0]?.near ?? 0),
    vendors: rows.map((row) => ({
      ...toCard(row as CardRow),
      distanceKm:
        finite(opts.lat) && finite(opts.lon) && row.lat !== null && row.lon !== null
          ? haversineKm(opts.lat, opts.lon, Number(row.lat), Number(row.lon))
          : null,
    })),
  };
}

/** One dot on the vendor map: slug, name, latitude, longitude. */
export type VendorPoint = [slug: string, name: string, lat: number, lon: number];

export const VENDOR_POINTS_PER_PART = 20_000;

/**
 * Map dots. With no search or filter it pages through every located listing
 * (`part` 0, 1, 2...); with one it returns up to 5,000 matches.
 */
export async function getDirectoryVendorPoints(opts: VendorSearchOptions & { part?: number }): Promise<VendorPoint[]> {
  const { where } = searchParts({ ...opts, bbox: undefined });
  const filtered = Boolean(opts.q?.trim() || opts.codes?.length || opts.organic);
  const rows = await getDb()
    .select({ slug: directoryVendors.slug, name: directoryVendors.name, lat: directoryVendors.lat, lon: directoryVendors.lon })
    .from(directoryVendors)
    .where(and(where, sql`${directoryVendors.lat} is not null`, sql`${directoryVendors.lon} is not null`))
    .orderBy(asc(directoryVendors.slug))
    .offset(filtered ? 0 : Math.max(0, Math.floor(opts.part ?? 0)) * VENDOR_POINTS_PER_PART)
    .limit(filtered ? 5000 : VENDOR_POINTS_PER_PART);
  return rows.map((r) => [r.slug, r.name, Math.round(Number(r.lat) * 1e4) / 1e4, Math.round(Number(r.lon) * 1e4) / 1e4]);
}
