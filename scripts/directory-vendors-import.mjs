#!/usr/bin/env node
// Loads the vendor directory downloaded by scripts/tap4vendors-download.mjs
// into the directory_vendors table. Safe to run again at any time: rows are
// matched on (source, source_id) and updated in place. Photos, claims and
// admin take-downs are never overwritten here; photos are copied by
// scripts/directory-vendors-photos.mjs.
//
//   node --experimental-strip-types --env-file=.env.devtest scripts/directory-vendors-import.mjs
//   ... --dry-run      map everything, print counts, write nothing
//   ... --limit 500    only the first 500 vendors (for a trial)
//   ... --in <dir>     download folder (default data/raw/tap4vendors)
//
// The database is whatever DATABASE_URL points at: .env.devtest is the Neon
// dev branch, .env.local is production.

import { readFile, access } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import path from 'node:path';
import { Client } from '@neondatabase/serverless';
import {
  cleanPlaceName,
  cleanText,
  cleanUrl,
  isIndexable,
  normalizeCountry,
  normalizeState,
  isPlaceholderProduct,
  productCodesFor,
  socialUrl,
  splitWebsite,
} from '../src/lib/directoryVendorRules.ts';

const SOURCE = 'tap4vendors';
const MAX_PHOTOS = 7; // cover plus six product photos, like account vendor profiles
const BATCH = 400;

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const DRY_RUN = args.includes('--dry-run');
const LIMIT = Number(opt('limit', Infinity));
const IN = path.resolve(opt('in', 'data/raw/tap4vendors'));

const exists = (p) => access(p).then(() => true, () => false);

async function* readVendors() {
  const lines = createInterface({ input: createReadStream(path.join(IN, 'vendors.jsonl')), crlfDelay: Infinity });
  for await (const line of lines) if (line.trim()) yield JSON.parse(line);
}

async function readDetail(id) {
  const file = path.join(IN, 'details', `${id}.json`);
  return (await exists(file)) ? JSON.parse(await readFile(file, 'utf8')) : null;
}

/** Original photo URLs to copy: the cover, then primary product photos. */
function photoSources(rec, detail) {
  const out = [];
  const seen = new Set();
  const add = (url, alt) => {
    const clean = cleanUrl(url);
    if (!clean || seen.has(clean) || out.length >= MAX_PHOTOS) return;
    seen.add(clean);
    out.push({ url: clean, alt });
  };
  const name = cleanText(rec.name);
  add(rec.photo_url, `${name}`);
  for (const product of detail?.product ?? []) {
    if (!product) continue;
    const images = [...(product.images ?? [])].sort((a, b) => Number(b.is_primary) - Number(a.is_primary));
    const first = images.find((im) => im?.image_url && !im.is_row_deleted);
    if (first) add(first.image_url, `${cleanText(product.name) ?? 'Product'} from ${name}`);
  }
  return out;
}

function toRow(rec, detail) {
  const name = cleanText(rec.name);
  const slug = cleanText(rec.source_slug);
  if (!name || !slug || !/^[a-z0-9-]{1,80}$/.test(slug)) return null;

  const linkedProfiles = [
    ['facebook', rec.facebook],
    ['instagram', rec.instagram],
    ['x', rec.twitter],
    ['other', rec.pinterest],
  ]
    .map(([platform, value]) => ({ platform, url: socialUrl(platform, value) }))
    .filter((p) => p.url);

  const products = [];
  const seenProducts = new Set();
  for (const p of rec.products ?? []) {
    const pname = cleanText(p?.name);
    if (!pname || isPlaceholderProduct(pname) || seenProducts.has(pname.toLowerCase())) continue;
    seenProducts.add(pname.toLowerCase());
    products.push({
      name: pname,
      ...(cleanText(p.category) ? { category: cleanText(p.category) } : {}),
      ...(p.organic ? { organic: true } : {}),
      ...(p.months?.length ? { months: p.months } : {}),
    });
  }

  const description = cleanText(rec.description);
  const pendingPhotos = photoSources(rec, detail);
  const { website, socialProfiles } = splitWebsite(cleanUrl(rec.website), linkedProfiles);
  const state = normalizeState(rec.state);
  const year = Number(rec.year_established);
  const lat = Number(rec.latitude);
  const lon = Number(rec.longitude);
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lon) && !(lat === 0 && lon === 0);

  return {
    source: SOURCE,
    source_id: String(rec.source_id),
    slug,
    name,
    description,
    vendor_type: cleanText(rec.vendor_type),
    year_established: Number.isInteger(year) && year > 1700 && year <= new Date().getFullYear() ? year : null,
    city: cleanPlaceName(rec.city),
    state,
    zip: cleanText(rec.zip),
    country: normalizeCountry(rec.country, rec.state),
    lat: hasCoords ? lat : null,
    lon: hasCoords ? lon : null,
    location_approximate: rec.location_is_approximate !== false,
    website,
    social_profiles: socialProfiles,
    products,
    product_codes: productCodesFor((rec.categories ?? []).filter((c) => typeof c === 'string'),products.map((p) => p.name)),
    farm: {
      ...(rec.is_farm ? { isFarm: true } : {}),
      ...(rec.certified_organic ? { certifiedOrganic: true } : {}),
      ...(rec.organic ? { organic: true } : {}),
      ...(rec.cultivated_acres ? { acres: rec.cultivated_acres } : {}),
    },
    pending_photos: pendingPhotos,
    indexable: isIndexable({ website, products, description, photoCount: pendingPhotos.length }),
    source_updated_at: detail?.modified_on ?? detail?.created_on ?? null,
  };
}

const COLUMNS = [
  'source', 'source_id', 'slug', 'name', 'description', 'vendor_type', 'year_established', 'city', 'state', 'zip',
  'country', 'lat', 'lon', 'location_approximate', 'website', 'social_profiles', 'products', 'product_codes', 'farm',
  'pending_photos', 'indexable', 'source_updated_at',
];
const JSON_COLUMNS = new Set(['social_profiles', 'products', 'product_codes', 'farm', 'pending_photos']);

// Everything the source owns is refreshed. Photos already copied are kept
// (pending_photos only changes while nothing has been copied yet), and a
// listing an admin hid stays out of search.
const UPDATE_SQL = COLUMNS.filter((c) => !['source', 'source_id', 'pending_photos', 'indexable', 'slug'].includes(c))
  .map((c) => `${c} = excluded.${c}`)
  .concat([
    `pending_photos = case when directory_vendors.photos_synced_at is null then excluded.pending_photos else directory_vendors.pending_photos end`,
    `indexable = excluded.indexable and directory_vendors.hidden_at is null`,
    `updated_at = now()`,
  ])
  .join(', ');

async function upsert(client, rows) {
  const params = [];
  const tuples = rows.map((row) => {
    const placeholders = COLUMNS.map((c) => {
      params.push(JSON_COLUMNS.has(c) ? JSON.stringify(row[c]) : row[c]);
      return JSON_COLUMNS.has(c) ? `$${params.length}::jsonb` : `$${params.length}`;
    });
    return `(${placeholders.join(', ')})`;
  });
  const result = await client.query(
    `insert into directory_vendors (${COLUMNS.join(', ')}) values ${tuples.join(', ')}
     on conflict (source, source_id) do update set ${UPDATE_SQL}
     returning (xmax = 0) as inserted`,
    params,
  );
  return result.rows.filter((r) => r.inserted).length;
}

async function main() {
  if (!(await exists(path.join(IN, 'vendors.jsonl')))) {
    throw new Error(`No ${IN}/vendors.jsonl. Run scripts/tap4vendors-download.mjs (or --combine-only) first.`);
  }

  let client = null;
  let takenSlugs = new Set();
  if (!DRY_RUN) {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set. Pass --env-file=.env.devtest (dev) or .env.local (production).');
    client = new Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    const host = process.env.DATABASE_URL.replace(/^.*@([^/.:]+).*$/, '$1');
    console.log(`Writing to ${host}`);
    // Account vendors own their slugs; a listing with the same slug gets a suffix.
    takenSlugs = new Set((await client.query('select slug from vendors')).rows.map((r) => r.slug));
  }

  const counts = { read: 0, skipped: 0, mapped: 0, inserted: 0, updated: 0, indexable: 0, withCoords: 0, photoSources: 0, renamed: 0 };
  let batch = [];
  const flush = async () => {
    if (!batch.length) return;
    if (client) {
      const inserted = await upsert(client, batch);
      counts.inserted += inserted;
      counts.updated += batch.length - inserted;
      if ((counts.inserted + counts.updated) % 4000 < BATCH) console.log(`  ${counts.inserted + counts.updated} written`);
    }
    batch = [];
  };

  try {
    for await (const rec of readVendors()) {
      if (counts.read >= LIMIT) break;
      counts.read++;
      const row = toRow(rec, await readDetail(rec.source_id));
      if (!row) {
        counts.skipped++;
        continue;
      }
      if (takenSlugs.has(row.slug)) {
        row.slug = `${row.slug.slice(0, 72)}-listing`;
        counts.renamed++;
      }
      counts.mapped++;
      if (row.indexable) counts.indexable++;
      if (row.lat !== null) counts.withCoords++;
      counts.photoSources += row.pending_photos.length;
      batch.push(row);
      if (batch.length >= BATCH) await flush();
    }
    await flush();
    // The vendor search reads one lowercase string per listing (trigram index).
    if (client) {
      await client.query(
        `update directory_vendors
            set search_text = lower(concat_ws(' ', name, city, state, vendor_type,
                  (select string_agg(p->>'name', ' ') from jsonb_array_elements(products) p)))
          where source = $1`,
        [SOURCE],
      );
      console.log('  search text refreshed');
    }
  } finally {
    if (client) await client.end().catch(() => {});
  }

  console.log(JSON.stringify(counts, null, 2));
  if (DRY_RUN) console.log('Dry run: nothing written.');
}

main().catch((err) => {
  // Driver errors can include connection details; print only the message.
  console.error(`Import failed: ${String(err?.message ?? err).replace(/postgres(ql)?:\/\/\S+/g, '<database url>')}`);
  process.exit(1);
});
