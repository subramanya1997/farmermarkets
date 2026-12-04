#!/usr/bin/env node
// Downloads the public vendor directory from tap4vendors.com into a local,
// gitignored folder. Run it yourself; it never writes to the database.
//
//   node scripts/tap4vendors-download.mjs              list pages, details, combine
//   node scripts/tap4vendors-download.mjs --list-only  list pages only (no socials)
//   node scripts/tap4vendors-download.mjs --max-pages 2  small trial run
//
// Options:
//   --out <dir>          output folder (default data/raw/tap4vendors)
//   --concurrency <n>    parallel detail requests (default 2)
//   --delay-ms <n>       pause after each request, per worker (default 250)
//   --max-pages <n>      stop after n list pages (for testing)
//   --list-only          skip the per-vendor detail step
//   --combine-only       just rebuild vendors.jsonl from what is on disk
//
// It is resumable: every page and every vendor is saved as its own file, and
// files already on disk are skipped. Stop it with Ctrl+C and run it again.
//
// Output:
//   <out>/pages/0001.json     raw list pages (100 vendors each)
//   <out>/details/<id>.json   raw detail records (socials, farm profile, seasons)
//   <out>/vendors.jsonl       one cleaned vendor per line, ready for an import step

import { mkdir, readFile, readdir, writeFile, rename, access } from 'node:fs/promises';
import path from 'node:path';

const BASE = 'https://tap4vendors.com/api/vendors';
const PAGE_SIZE = 100; // the API rejects anything above 100

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const OUT = path.resolve(opt('out', 'data/raw/tap4vendors'));
const CONCURRENCY = Math.max(1, Number(opt('concurrency', 2)));
const DELAY_MS = Math.max(0, Number(opt('delay-ms', 250)));
const MAX_PAGES = Number(opt('max-pages', Infinity));
const PAGES_DIR = path.join(OUT, 'pages');
const DETAILS_DIR = path.join(OUT, 'details');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const exists = (p) => access(p).then(() => true, () => false);

let stopping = false;
process.on('SIGINT', () => {
  if (stopping) process.exit(130);
  stopping = true;
  console.log('\nStopping after in-flight requests. Run again to resume.');
});

async function getJson(url, attempt = 1) {
  try {
    const res = await fetch(url, {
      headers: { accept: 'application/json', 'user-agent': 'vendor-directory-download/1.0' },
      signal: AbortSignal.timeout(60_000),
    });
    if (res.status === 404) return null;
    if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return await res.json();
  } catch (err) {
    if (attempt >= 6) throw err;
    const wait = Math.min(60_000, 2000 * 2 ** (attempt - 1));
    console.warn(`  retry ${attempt} in ${wait / 1000}s (${err.message}) ${url}`);
    await sleep(wait);
    return getJson(url, attempt + 1);
  }
}

async function saveJson(file, data) {
  const tmp = `${file}.tmp`;
  await writeFile(tmp, JSON.stringify(data));
  await rename(tmp, file); // never leave a half-written file behind
}

async function downloadPages() {
  await mkdir(PAGES_DIR, { recursive: true });
  const first = await getJson(`${BASE}/?limit=${PAGE_SIZE}&offset=0`);
  const totalPages = Math.min(Math.ceil(first.total / PAGE_SIZE), MAX_PAGES);
  console.log(`${first.total} vendors, ${totalPages} pages of ${PAGE_SIZE}`);
  await saveJson(path.join(PAGES_DIR, '0001.json'), first);

  for (let page = 2; page <= totalPages && !stopping; page++) {
    const file = path.join(PAGES_DIR, `${String(page).padStart(4, '0')}.json`);
    if (await exists(file)) continue;
    const data = await getJson(`${BASE}/?limit=${PAGE_SIZE}&offset=${(page - 1) * PAGE_SIZE}`);
    await saveJson(file, data);
    if (page % 25 === 0 || page === totalPages) console.log(`  page ${page}/${totalPages}`);
    await sleep(DELAY_MS);
  }
}

async function listedVendors() {
  const files = (await readdir(PAGES_DIR)).filter((f) => f.endsWith('.json')).sort();
  const byId = new Map();
  for (const f of files) {
    const page = JSON.parse(await readFile(path.join(PAGES_DIR, f), 'utf8'));
    for (const v of page.results ?? []) byId.set(v.vendor_id, v);
  }
  return byId;
}

async function downloadDetails(ids) {
  await mkdir(DETAILS_DIR, { recursive: true });
  const have = new Set((await readdir(DETAILS_DIR)).map((f) => f.replace('.json', '')));
  const todo = ids.filter((id) => !have.has(String(id)));
  console.log(`Details: ${have.size} on disk, ${todo.length} to fetch`);

  let done = 0;
  let missing = 0;
  const started = Date.now();
  const worker = async () => {
    while (todo.length && !stopping) {
      const id = todo.shift();
      const data = await getJson(`${BASE}/${id}`);
      if (data) await saveJson(path.join(DETAILS_DIR, `${id}.json`), data);
      else missing++;
      done++;
      if (done % 500 === 0) {
        const rate = done / ((Date.now() - started) / 1000);
        const left = Math.round(todo.length / rate / 60);
        console.log(`  ${done} fetched, ${todo.length} left, about ${left} min to go`);
      }
      await sleep(DELAY_MS);
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  if (missing) console.log(`  ${missing} vendors returned 404 (removed since listing)`);
}

// Turns "", " ", " " and null into null, and trims everything else.
const clean = (v) => {
  if (typeof v !== 'string') return v ?? null;
  const t = v.replace(/ /g, ' ').trim();
  return t === '' ? null : t;
};
const url = (v) => {
  const t = clean(v);
  if (!t) return null;
  return /^https?:\/\//i.test(t) ? t : `https://${t.replace(/^\/+/, '')}`;
};

function toRecord(listed, detail) {
  const biz = detail?.business?.[0] ?? {};
  return {
    source: 'tap4vendors',
    source_id: listed.vendor_id,
    source_slug: listed.slug,
    name: clean(listed.company),
    description: clean(listed.description),
    vendor_type: clean(listed.vendor_type),
    year_established: listed.year_established ?? null,
    city: clean(listed.city),
    state: clean(listed.state_code),
    zip: clean(listed.zip),
    country: clean(listed.country),
    latitude: listed.latitude ?? null,
    longitude: listed.longitude ?? null,
    location_is_approximate: Boolean(listed.approx_loc),
    website: url(listed.website),
    photo_url: url(listed.photo_url),
    facebook: url(detail?.facebook_profile),
    instagram: url(detail?.instagram_profile),
    twitter: clean(detail?.twitter_handle),
    pinterest: url(detail?.pinterest_profile),
    phone: clean(biz.phone1),
    organic: Boolean(listed.deals_organic),
    certified_organic: Boolean(biz.cert_organic),
    is_farm: Boolean(biz.is_farm),
    cultivated_acres: biz.cultivated_acres ?? null,
    categories: (listed.product_categories ?? []).map((c) => c.pc_name),
    products: (detail?.product ?? listed.product_names ?? []).filter(Boolean).map((p) =>
      typeof p === 'string'
        ? { name: p }
        : {
            name: clean(p.name),
            category: p.category?.name ?? null,
            organic: Boolean(p.is_organic),
            months: Object.entries(p.availability ?? {})
              .filter(([, on]) => on)
              .map(([m]) => m),
          },
    ),
    is_active_vendor: Boolean(listed.is_active_vendor),
    source_created_on: detail?.created_on ?? null,
    source_modified_on: detail?.modified_on ?? null,
    has_detail: Boolean(detail),
  };
  // Deliberately left out: password, email, first/last name, user_id.
}

async function combine() {
  const listed = await listedVendors();
  const lines = [];
  let withDetail = 0;
  let withSocial = 0;
  for (const v of listed.values()) {
    const file = path.join(DETAILS_DIR, `${v.vendor_id}.json`);
    const detail = (await exists(file)) ? JSON.parse(await readFile(file, 'utf8')) : null;
    const rec = toRecord(v, detail);
    if (rec.has_detail) withDetail++;
    if (rec.facebook || rec.instagram || rec.twitter || rec.pinterest) withSocial++;
    lines.push(JSON.stringify(rec));
  }
  await writeFile(path.join(OUT, 'vendors.jsonl'), lines.join('\n') + '\n');
  console.log(
    `Wrote ${lines.length} vendors to ${path.relative(process.cwd(), OUT)}/vendors.jsonl ` +
      `(${withDetail} with details, ${withSocial} with a social link)`,
  );
}

async function main() {
  await mkdir(OUT, { recursive: true });
  if (!flag('combine-only')) {
    await downloadPages();
    if (!flag('list-only') && !stopping) {
      await downloadDetails([...(await listedVendors()).keys()]);
    }
  }
  await combine();
  if (stopping) process.exit(130);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
