#!/usr/bin/env node
// For every vendor already downloaded by scripts/tap4vendors-download.mjs,
// fetches https://tap4vendors.com/api/vendors/slug/<slug>?stat=true and saves it.
// At the end it lists any fields this endpoint returned that the regular
// detail record (details/<id>.json) did not have.
//
//   node scripts/tap4vendors-slug-details.mjs              all vendors
//   node scripts/tap4vendors-slug-details.mjs --max 50     trial run
//   node scripts/tap4vendors-slug-details.mjs --no-stat    leave off ?stat=true
//
// Options:
//   --out <dir>          same folder the downloader used (default data/raw/tap4vendors)
//   --concurrency <n>    parallel requests (default 2)
//   --delay-ms <n>       pause after each request, per worker (default 250)
//   --max <n>            only the first n vendors
//
// Resumable: each vendor is saved as slug-details/<id>.json; existing files are skipped.

import { mkdir, readFile, readdir, writeFile, rename, access } from 'node:fs/promises';
import path from 'node:path';

const BASE = 'https://tap4vendors.com/api/vendors/slug';

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const OUT = path.resolve(opt('out', 'data/raw/tap4vendors'));
const CONCURRENCY = Math.max(1, Number(opt('concurrency', 2)));
const DELAY_MS = Math.max(0, Number(opt('delay-ms', 250)));
const MAX = Number(opt('max', Infinity));
const QUERY = flag('no-stat') ? '' : '?stat=true';
const PAGES_DIR = path.join(OUT, 'pages');
const DETAILS_DIR = path.join(OUT, 'details');
const SLUG_DIR = path.join(OUT, 'slug-details');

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
  await rename(tmp, file);
}

async function listedVendors() {
  if (!(await exists(PAGES_DIR))) {
    throw new Error(`No list pages in ${PAGES_DIR}. Run scripts/tap4vendors-download.mjs first.`);
  }
  const files = (await readdir(PAGES_DIR)).filter((f) => f.endsWith('.json')).sort();
  const out = [];
  for (const f of files) {
    const page = JSON.parse(await readFile(path.join(PAGES_DIR, f), 'utf8'));
    for (const v of page.results ?? []) if (v.slug) out.push({ id: v.vendor_id, slug: v.slug });
  }
  return out.slice(0, MAX);
}

async function download(vendors) {
  await mkdir(SLUG_DIR, { recursive: true });
  const have = new Set((await readdir(SLUG_DIR)).map((f) => f.replace('.json', '')));
  const todo = vendors.filter((v) => !have.has(String(v.id)));
  console.log(`${vendors.length} vendors: ${vendors.length - todo.length} on disk, ${todo.length} to fetch`);

  let done = 0;
  let missing = 0;
  const started = Date.now();
  const worker = async () => {
    while (todo.length && !stopping) {
      const v = todo.shift();
      const data = await getJson(`${BASE}/${encodeURIComponent(v.slug)}${QUERY}`);
      if (data) await saveJson(path.join(SLUG_DIR, `${v.id}.json`), data);
      else missing++;
      done++;
      if (done % 500 === 0) {
        const rate = done / ((Date.now() - started) / 1000);
        console.log(`  ${done} fetched, ${todo.length} left, about ${Math.round(todo.length / rate / 60)} min to go`);
      }
      await sleep(DELAY_MS);
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  if (missing) console.log(`  ${missing} slugs returned 404`);
}

// Collects every key path ("business[].phone1") so nested extras are found too.
function keyPaths(value, prefix = '', acc = new Set()) {
  if (Array.isArray(value)) {
    for (const item of value) keyPaths(item, `${prefix}[]`, acc);
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      const p = prefix ? `${prefix}.${k}` : k;
      acc.add(p);
      keyPaths(v, p, acc);
    }
  }
  return acc;
}

async function compare(vendors) {
  const extra = new Map(); // field -> number of vendors that had it only here
  let compared = 0;
  let changed = 0;
  for (const v of vendors) {
    const slugFile = path.join(SLUG_DIR, `${v.id}.json`);
    const detailFile = path.join(DETAILS_DIR, `${v.id}.json`);
    if (!(await exists(slugFile)) || !(await exists(detailFile))) continue;
    const slugData = JSON.parse(await readFile(slugFile, 'utf8'));
    const detail = JSON.parse(await readFile(detailFile, 'utf8'));
    compared++;
    const base = keyPaths(detail);
    for (const p of keyPaths(slugData)) if (!base.has(p)) extra.set(p, (extra.get(p) ?? 0) + 1);
    if (JSON.stringify(slugData) !== JSON.stringify(detail)) changed++;
  }

  if (!compared) {
    console.log('No regular detail records to compare against; skipped the comparison.');
    return;
  }
  console.log(`Compared ${compared} vendors with their regular detail record:`);
  console.log(`  ${changed} differ in some value (edits made between the two downloads also count)`);
  if (!extra.size) {
    console.log('  no fields that exist only on the slug endpoint');
  } else {
    console.log('  fields only on the slug endpoint (vendors that had them):');
    for (const [p, n] of [...extra].sort((a, b) => b[1] - a[1])) console.log(`    ${p}: ${n}`);
  }
  await saveJson(path.join(OUT, 'slug-extra-fields.json'), Object.fromEntries(extra));
}

async function main() {
  const vendors = await listedVendors();
  await download(vendors);
  await compare(vendors);
  if (stopping) process.exit(130);
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
