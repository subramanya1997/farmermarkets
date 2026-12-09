/**
 * Cross-market vendor and product search: finds vendors (both directory
 * vendors and registered vendor profiles) by name, product, or category,
 * and returns them with their markets for the public /vendors/search page.
 */
import 'server-only';
import { and, eq, ilike, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { dbSchema, getDb } from '@/db';
import { getMarketsByIds } from './organizer';
import type { DirectoryProductCode } from './directoryVendorRules';
import type { VendorProfile } from './vendorProfile';
import { PRODUCT_CODES } from './listingEdits';

const { vendors, vendorApplications, directoryVendors } = dbSchema;

export interface VendorSearchMarket {
  id: string;
  slug: string;
  name: string;
  city?: string;
  state?: string;
}

export interface VendorSearchResult {
  slug: string;
  name: string;
  description?: string;
  productCodes: DirectoryProductCode[];
  products: string[];
  cover?: { url: string; alt?: string };
  markets: VendorSearchMarket[];
  /** 'registered' for vendors with approved profiles, 'directory' for imported listings */
  source: 'registered' | 'directory';
}

export interface VendorSearchOptions {
  query: string;
  limit?: number;
  offset?: number;
}

export interface VendorSearchResponse {
  results: VendorSearchResult[];
  total: number;
  hasMore: boolean;
}

const MAX_RESULTS = 50;

/**
 * Search for vendors by name, product, or category. Returns both registered
 * vendors with approved profiles and directory vendors (imported listings).
 */
export async function searchVendorsAndProducts(options: VendorSearchOptions): Promise<VendorSearchResponse> {
  const { query = '', limit = 20, offset = 0 } = options;
  const q = query.trim().toLowerCase();
  
  if (!q || q.length < 2) {
    return { results: [], total: 0, hasMore: false };
  }

  const actualLimit = Math.min(limit, MAX_RESULTS);
  
  try {
    // Search registered vendors with approved profiles
    const registeredVendors = await searchRegisteredVendors(q, actualLimit, offset);
    
    // Search directory vendors (imported listings)
    const directoryResults = await searchDirectoryVendorsByProduct(q, actualLimit, offset);
    
    // Combine and deduplicate results (registered vendors take precedence)
    const registeredSlugs = new Set(registeredVendors.map(v => v.slug));
    const uniqueDirectoryResults = directoryResults.filter(v => !registeredSlugs.has(v.slug));
    
    const allResults = [...registeredVendors, ...uniqueDirectoryResults];
    const total = allResults.length;
    const hasMore = total >= actualLimit;
    
    return {
      results: allResults.slice(0, actualLimit),
      total,
      hasMore,
    };
  } catch (error) {
    console.error('Vendor search failed:', error);
    return { results: [], total: 0, hasMore: false };
  }
}

/**
 * Search registered vendors (with approved profiles) by name or product.
 */
async function searchRegisteredVendors(query: string, limit: number, offset: number): Promise<VendorSearchResult[]> {
  const db = getDb();
  
  // Check if query matches a product category code or label
  const matchingCodes = PRODUCT_CODES.filter(code => 
    code.includes(query.replace(/\s+/g, '_')) ||
    query.includes(code.replace(/_/g, ' '))
  );
  
  const conditions = [
    // Search by vendor name
    ilike(vendors.name, `%${query}%`),
  ];
  
  // If we have matching product codes, search by those
  if (matchingCodes.length > 0) {
    conditions.push(sql`${vendors.profile}::jsonb->'products' ?| array[${sql.join(matchingCodes.map(c => sql.raw(`'${c}'`)), sql`, `)}]`);
  }
  
  // Also search in product items (specialties)
  conditions.push(sql`exists (
    select 1 from jsonb_array_elements_text(${vendors.profile}::jsonb->'items') as item
    where lower(item) like ${`%${query}%`}
  )`);
  
  const vendorRows = await db
    .select({
      id: vendors.id,
      slug: vendors.slug,
      name: vendors.name,
      profile: vendors.profile,
    })
    .from(vendors)
    .where(
      and(
        isNotNull(vendors.profile),
        isNull(vendors.suspendedAt),
        or(...conditions)
      )
    )
    .limit(limit)
    .offset(offset);
  
  if (vendorRows.length === 0) {
    return [];
  }
  
  // Get vendor IDs for fetching applications
  const vendorIds = vendorRows.map(v => v.id);
  
  // Get approved applications with market info
  const applicationRows = await db
    .select({
      vendorId: vendorApplications.vendorId,
      marketId: vendorApplications.marketId,
    })
    .from(vendorApplications)
    .where(
      and(
        inArray(vendorApplications.vendorId, vendorIds),
        eq(vendorApplications.status, 'approved')
      )
    );
  
  // Group applications by vendor
  const applicationsByVendor = new Map<string, string[]>();
  for (const app of applicationRows) {
    const marketIds = applicationsByVendor.get(app.vendorId) || [];
    marketIds.push(app.marketId);
    applicationsByVendor.set(app.vendorId, marketIds);
  }
  
  // Fetch market details
  const allMarketIds = [...new Set(applicationRows.map(a => a.marketId))];
  const markets = await getMarketsByIds(allMarketIds);
  const marketsById = new Map(markets.map(m => [m.id, m]));
  
  // Build results
  const results: VendorSearchResult[] = [];
  
  for (const vendorRow of vendorRows) {
    const profile = vendorRow.profile as VendorProfile | null;
    if (!profile) continue;
    
    const marketIds = applicationsByVendor.get(vendorRow.id) || [];
    const vendorMarkets: VendorSearchMarket[] = marketIds
      .map(id => {
        const market = marketsById.get(id);
        if (!market) return null;
        return {
          id: market.id,
          slug: market.slug,
          name: market.name,
          city: market.city || undefined,
          state: market.state || undefined,
        };
      })
      .filter((m): m is VendorSearchMarket => m !== null);
    
    const cover = profile.photos[0];
    
    results.push({
      slug: vendorRow.slug,
      name: profile.name || vendorRow.name,
      description: profile.description || undefined,
      productCodes: profile.products as DirectoryProductCode[],
      products: profile.items,
      cover: cover ? { url: cover.url, alt: cover.alt } : undefined,
      markets: vendorMarkets,
      source: 'registered',
    });
  }
  
  return results;
}

/**
 * Search directory vendors (imported listings) by name or product.
 */
async function searchDirectoryVendorsByProduct(query: string, limit: number, offset: number): Promise<VendorSearchResult[]> {
  const db = getDb();
  
  const rows = await db
    .select({
      slug: directoryVendors.slug,
      name: directoryVendors.name,
      description: directoryVendors.description,
      productCodes: directoryVendors.productCodes,
      products: directoryVendors.products,
      photos: directoryVendors.photos,
      city: directoryVendors.city,
      state: directoryVendors.state,
    })
    .from(directoryVendors)
    .where(
      and(
        isNull(directoryVendors.hiddenAt),
        isNull(directoryVendors.claimedVendorId),
        or(
          // Search by vendor name
          ilike(directoryVendors.name, `%${query}%`),
          // Search in product codes
          sql`${directoryVendors.productCodes}::text ilike ${`%${query}%`}`,
          // Search in product names
          sql`exists (
            select 1 from jsonb_array_elements(${directoryVendors.products}) as p
            where lower(p->>'name') like ${`%${query}%`}
          )`,
          // Search in search text
          sql`${directoryVendors.searchText} like ${`%${query}%`}`
        )
      )
    )
    .limit(limit)
    .offset(offset);
  
  return rows.map(row => {
    const photos = Array.isArray(row.photos) ? row.photos : [];
    const cover = photos[0] as { url: string; alt?: string } | undefined;
    const products = Array.isArray(row.products) 
      ? (row.products as Array<{ name: string }>).map(p => p.name).filter(Boolean)
      : [];
    
    return {
      slug: row.slug,
      name: row.name,
      description: row.description || undefined,
      productCodes: (Array.isArray(row.productCodes) ? row.productCodes : []) as DirectoryProductCode[],
      products,
      cover,
      markets: [], // Directory vendors don't have specific market associations in this context
      source: 'directory' as const,
    };
  });
}
