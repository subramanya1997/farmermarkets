#!/usr/bin/env node
// Copies directory vendor photos into our public Blob store and records them
// on each listing. Run scripts/directory-vendors-import.mjs first: it leaves
// the original URLs in `pending_photos`.
//
//   node --env-file=.env.devtest scripts/directory-vendors-photos.mjs
//   ... --limit 20          only 20 listings (richest first)
//   ... --slug <slug>       one listing
//   ... --concurrency 6     listings in parallel (default 4)
//
// Each photo is resized to at most 1200px wide, saved as WebP under
// vendors/dir/<source>-<id>/<n>.webp (overwriting a previous copy), so a
// rerun is safe. Listings already copied are skipped. Ctrl+C stops cleanly.
//
// DATABASE_URL picks the database; BLOB_READ_WRITE_TOKEN (from .env.local)
// is the public photo store, which production and dev share.

import { Client } from '@neondatabase/serverless';
import { put } from '@vercel/blob';
import sharp from 'sharp';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const LIMIT = Number(opt('limit', 1e9));
const SLUG = opt('slug', null);
const CONCURRENCY = Math.max(1, Number(opt('concurrency', 4)));
const MAX_WIDTH = 1200;
const MAX_BYTES = 15 * 1024 * 1024;

let stopping = false;
process.on('SIGINT', () => {
  if (stopping) process.exit(130);
  stopping = true;
  console.log('\nStopping after the listings in progress. Run again to resume.');
});

async function fetchImage(url) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
      if (res.status === 404 || res.status === 403) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      return buf.length > 0 && buf.length <= MAX_BYTES ? buf : null;
    } catch {
      if (attempt === 3) return null;
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
  return null;
}

async function copyPhoto(listing, photo, index) {
  const original = await fetchImage(photo.url);
  if (!original) return null;
  let out;
  try {
    out = await sharp(original, { failOn: 'none' })
      .rotate()
      .resize({ width: MAX_WIDTH, withoutEnlargement: true })
      .webp({ quality: 78 })
      .toBuffer({ resolveWithObject: true });
  } catch {
    return null; // not an image we can read
  }
  const pathname = `vendors/dir/${listing.source}-${listing.source_id}/${index}.webp`;
  const blob = await put(pathname, out.data, {
    access: 'public',
    contentType: 'image/webp',
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 60 * 60 * 24 * 365,
  });
  return { url: blob.url, pathname: blob.pathname, width: out.info.width, height: out.info.height, alt: photo.alt };
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set. Pass --env-file=.env.devtest (dev) or .env.local (production).');
  if (!process.env.BLOB_READ_WRITE_TOKEN) throw new Error('BLOB_READ_WRITE_TOKEN is not set (it lives in .env.local).');
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  console.log(`Database ${process.env.DATABASE_URL.replace(/^.*@([^/.:]+).*$/, '$1')}`);

  const { rows } = await client.query(
    `select id, source, source_id, slug, pending_photos
       from directory_vendors
      where photos_synced_at is null and hidden_at is null
        and jsonb_array_length(pending_photos) > 0
        ${SLUG ? 'and slug = $2' : ''}
      order by indexable desc, slug
      limit $1`,
    SLUG ? [LIMIT, SLUG] : [LIMIT],
  );
  console.log(`${rows.length} listings with photos to copy`);

  let done = 0;
  let photos = 0;
  let failed = 0;
  const started = Date.now();
  const queue = [...rows];
  const worker = async () => {
    while (queue.length && !stopping) {
      const listing = queue.shift();
      const copied = [];
      for (const [i, photo] of listing.pending_photos.entries()) {
        try {
          const result = await copyPhoto(listing, photo, i);
          if (result) copied.push(result);
          else failed++;
        } catch (err) {
          failed++;
          console.warn(`  ${listing.slug} photo ${i}: ${err.message}`);
        }
      }
      await client.query(
        `update directory_vendors
            set photos = $2::jsonb, pending_photos = '[]'::jsonb, photos_synced_at = now(), updated_at = now()
          where id = $1`,
        [listing.id, JSON.stringify(copied)],
      );
      photos += copied.length;
      done++;
      if (done % 100 === 0) {
        const rate = done / ((Date.now() - started) / 1000);
        console.log(`  ${done}/${rows.length} listings, ${photos} photos, about ${Math.round((rows.length - done) / rate / 60)} min to go`);
      }
    }
  };
  try {
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  } finally {
    await client.end().catch(() => {});
  }
  console.log(`Done: ${done} listings, ${photos} photos copied, ${failed} could not be read.`);
  if (stopping) process.exit(130);
}

main().catch((err) => {
  console.error(`Photo copy failed: ${String(err?.message ?? err).replace(/postgres(ql)?:\/\/\S+/g, '<database url>')}`);
  process.exit(1);
});
