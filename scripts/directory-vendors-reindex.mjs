#!/usr/bin/env node
// Recomputes `directory_vendors.indexable` from the rows as they are now.
//
// The flag is written at import time by `isIndexable`
// (src/lib/directoryVendorRules.ts). When that rule changes, the stored flags
// are stale until the next import; this brings them in step without one. The
// SQL below is the same rule: the business's own website, a description of
// 200+ characters, three or more products and at least one photo (copied or
// still waiting to be copied). Hidden listings are never indexable.
//
//   node --env-file=.env.local scripts/directory-vendors-reindex.mjs          # report only
//   node --env-file=.env.local scripts/directory-vendors-reindex.mjs --apply  # write
import { neon } from '@neondatabase/serverless';
import { MIN_INDEXABLE_DESCRIPTION, MIN_INDEXABLE_PRODUCTS } from '../src/lib/directoryVendorRules.ts';

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Run with --env-file=.env.local');
  process.exit(1);
}
const apply = process.argv.includes('--apply');
const sql = neon(process.env.DATABASE_URL);

const RULE = `(
  hidden_at is null
  and website is not null and website <> ''
  and length(btrim(coalesce(description, ''))) >= ${Number(MIN_INDEXABLE_DESCRIPTION)}
  and jsonb_array_length(products) >= ${Number(MIN_INDEXABLE_PRODUCTS)}
  and jsonb_array_length(photos) + jsonb_array_length(pending_photos) > 0
)`;

const [before] = await sql.query(
  `select count(*)::int as total,
          count(*) filter (where indexable)::int as indexable_now,
          count(*) filter (where ${RULE})::int as indexable_by_rule,
          count(*) filter (where indexable and not ${RULE})::int as to_remove,
          count(*) filter (where not indexable and ${RULE})::int as to_add
     from directory_vendors`,
);
console.log(before);

if (!apply) {
  console.log('Report only. Pass --apply to write.');
} else {
  const changed = await sql.query(
    `update directory_vendors set indexable = ${RULE}, updated_at = updated_at
      where indexable is distinct from ${RULE} returning 1`,
  );
  console.log(`Updated ${changed.length} rows.`);
}
