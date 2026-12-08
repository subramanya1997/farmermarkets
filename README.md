# Farmer Markets

Farmer Markets is a Next.js application for discovering local farmers markets. It provides searchable market listings, map-based browsing, individual market detail pages, regional landing pages, SEO metadata, structured data, sitemap generation, and JSON API endpoints backed by local snapshots.

The app is built as a public consumer directory for people who want to find nearby markets, check available products, compare payment options, and get location details before visiting.

## Features

- Use the 7,157-record legacy dataset plus a provenance-aware 1,975-record snapshot generated from official government feeds.
- Search markets by name, city, state, or address.
- Filter markets by products, payment options, production methods, and amenities.
- Sort nearby markets using browser geolocation when the user grants permission.
- Switch between grid and Leaflet map views.
- View market detail pages with location, hours, product, payment, and contact information.
- Browse state-specific market pages at `/markets/state/[state]`.
- Serve API responses for market lists and individual market records.
- Generate SEO metadata, Open Graph metadata, JSON-LD structured data, robots.txt, and sitemap.xml.
- Use responsive UI components built with React, Tailwind CSS, Radix UI primitives, and lucide-react icons.

## Tech Stack

- Next.js 16 App Router
- React 19
- TypeScript
- Tailwind CSS 4
- Radix UI primitives
- Leaflet and React Leaflet
- Vercel Analytics
- Local JSON data source

## Getting Started

Install dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Available Scripts

```bash
npm run dev
```

Starts the Next.js development server with Turbopack.

```bash
npm run build
```

Builds the production application.

```bash
npm run start
```

Starts the production server after a successful build.

```bash
npm run lint
```

Runs the configured lint command.

```bash
npm run data:update
```

Downloads enabled official sources, validates record counts and coordinates, preserves the last good records for a failed source, and atomically regenerates the official snapshot and manifest.

```bash
npm run data:update-legacy
```

Refreshes the legacy USDA source snapshot (`data/sources/legacy_markets.json`) against the live USDA AMS Local Food Directory, rebuilds the canonical market file, then pings the changed URLs to IndexNow. See [Legacy USDA refresh](#legacy-usda-refresh).

Useful flags:

- `--dry-run` — report what would change and write nothing.
- `--limit N` — only consider the first `N` records. A testing affordance: it bounds every kind of work, delistings included, so a partial pass never applies a whole-dataset conclusion.
- `--fixture <path>` — read a saved upstream payload instead of the network, for offline runs.

```bash
npm run data:check
npm run test:data
npm run test:data-legacy
```

Validates the generated snapshot/checksum and runs the ingestion parser, failure-retention, and legacy-refresh tests.

```bash
npm run data:enrichment
npm run data:enrichment:check
npm run data:archives:check
npm run data:archives:restore
npm run data:enrichment:audit:prepare
npm run data:enrichment:audit:progress
npm run data:enrichment:audit:check
npm run data:enrichment:audit:compile
npm run data:website-audit:prepare
npm run data:website-audit:progress
npm run data:website-detail:progress
npm run data:website-audit:promote -- --verified-at=YYYY-MM-DD
```

Validates the independently researched batches in `data/enrichment/` and builds
one canonical runtime file at `public/data/farmers_markets.json`. Every market
record carries its official websites, social profiles, exact schedules, Google
Maps link, visitor details, rich first-party facts, audit status, verification
dates, and field-level source citations. Refreshable upstream snapshots remain
under `data/sources/` as lossless rebuild inputs; the application never joins
multiple market files at runtime.

The audit commands split the entire current corpus into three stable shards and
track one disposition per market. `audit:progress` reports checkpoint coverage
while research is running; `audit:check` fails until every current market ID has
exactly one valid result. A checked-no-update or ambiguous result remains in the
ledger so it can be retried instead of being mistaken for verified absence.
`audit:compile` turns only the source-backed `verified_update` rows into normal
research batches; ambiguous and no-result rows never leak into visitor-facing
facts.

The website audit inventories every trusted site candidate separately from the
market-ID audit. It renders each unique page, follows a bounded set of
same-site visitor/FAQ pages for exact identity matches, and conservatively
promotes source-backed schedules, seasons, payments and food benefits,
accessibility and transport, amenities, policies, products/vendors, programs,
events, languages, newsletters, canonical socials, and FAQ-ready answers.

```bash
npm run indexnow:ping -- --dry-run https://www.farmermarkets.app/markets/some-market
```

Submits changed URLs to IndexNow. See [Search engine setup](#search-engine-setup).

```bash
npm run test:seo
```

Runs the SEO smoke tests (`scripts/seo-smoke.mjs`) against a running server. See [Measurement](#measurement).

```bash
npm run test:market-routes
npm run test:topic-routes
```

The other two server-dependent checks: sitemap and API route coverage, and the four topic pages' counts recomputed from the snapshots.

## Environment Variables

The app can run locally without required environment variables. Server-side API calls derive their base URL from the following optional variables:

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_API_BASE_URL` | Explicit API origin for server-side requests. |
| `VERCEL_URL` | Vercel-provided deployment hostname. |
| `NEXT_PUBLIC_VERCEL_URL` | Optional public deployment hostname fallback. |
| `NEXT_PUBLIC_GA_MEASUREMENT_ID` | Optional GA4 web-stream measurement ID override. Defaults to `G-S2P5DZTJC8`. |
| `RESEND_API_KEY` | Server-only Resend API key used to deliver discovery requests. |
| `DISCOVERY_FROM_EMAIL` | Verified sender used for discovery request emails. |
| `DISCOVERY_NOTIFICATION_EMAIL` | Private inbox that receives discovery requests. |
| `DISCOVERY_SLACK_WEBHOOK_URL` | Optional Slack incoming-webhook URL; discovery form submissions are also posted there (email remains the delivery of record) |
| `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` | Google Search Console verification token. No meta tag is rendered when unset. |
| `NEXT_PUBLIC_BING_SITE_VERIFICATION` | Bing Webmaster Tools `msvalidate.01` token. No meta tag is rendered when unset. |
| `NEXT_PUBLIC_ORG_SAMEAS` | Comma-separated absolute URLs added to `Organization.sameAs` (Wikidata item, social profiles). The public repository URL is always included; entries that are not absolute `http(s)` URLs are dropped. See [Entity presence](#entity-presence). |
| `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` | PostHog project token (`phc_...`). PostHog is off entirely when unset; development logs a console error saying so. |
| `NEXT_PUBLIC_POSTHOG_HOST` | PostHog Cloud ingestion host. Defaults to `https://us.i.posthog.com`; set `https://eu.i.posthog.com` for an EU project. Read at build time by the `/ingest` rewrites in `next.config.ts`. |
| `BETTER_AUTH_SECRET` | Signs organizer session cookies. Required wherever sign-in is used; generate with `openssl rand -base64 32`. |
| `BETTER_AUTH_URL` | Public origin for auth links in emails (`https://www.farmermarkets.app` in production, `http://localhost:3000` locally). Preview deployments use their own URL when unset. |
| `ADMIN_EMAILS` | Comma-separated verified emails allowed into `/admin`; they also get the review alerts. Falls back to `DISCOVERY_NOTIFICATION_EMAIL`. |
| `BLOB_READ_WRITE_TOKEN` | Vercel Blob store `farmermarkets-photos`, for organizer and vendor photo uploads. Added by the Vercel Blob integration. |
| `VENDOR_DOCS_READ_WRITE_TOKEN` | Private Vercel Blob store `farmermarkets-vendor-docs`, for vendor documents. Connect the store to the project with the custom prefix `VENDOR_DOCS`. Without it, document upload says it is not available yet. |
| `CRON_SECRET` | At least 32 characters. Vercel sends it as a bearer token to `/api/cron/paperwork-reminders`; the route answers 401 without it. Generate with `openssl rand -hex 32`. |
| `ORGANIZER_EMAIL_LOG_ONLY` | Set to `1` locally to print organizer emails (verification and reset links included) to the server console instead of sending them. |
| `RESEND_WEBHOOK_SECRET` | Signing secret (`whsec_...`) of the Resend webhook that posts to `/api/webhooks/resend`. Delivery status on organizer messages needs it; without it the endpoint answers 503 and messages stay at "Sent". |
| `INDEXNOW_KEY` | Overrides the committed IndexNow key during a rotation. |
| `INDEXNOW_DISABLE` | Set to `1` to skip all IndexNow submissions (CI, local runs). |

For local development, the app falls back to `http://localhost:3000`.

## Search engine setup

### Bing Webmaster Tools

1. Sign in at [bing.com/webmasters](https://www.bing.com/webmasters) and add `https://www.farmermarkets.app`. The fastest path is **Import from Google Search Console** — it carries the property and the verification across, and you can skip to step 4.
2. Otherwise choose the **HTML meta tag** verification method and copy the `content` value out of the `msvalidate.01` tag Bing shows.
3. Set `NEXT_PUBLIC_BING_SITE_VERIFICATION` to that value in the Vercel project's environment variables and redeploy. The tag is rendered by `src/app/layout.tsx`; it is emitted **only** when the variable is set to a non-empty value, so nothing changes for local or preview builds that leave it unset. Then press **Verify** in Bing.
4. Under **Sitemaps**, submit `https://www.farmermarkets.app/sitemap.xml` — the sitemap index, which points at the `/sitemap/{n}.xml` chunks.
5. The **AI Performance** report (left nav, under *Performance*) is where Bing shows citations and grounding queries from AI answers — currently the only direct measurement of AI-answer inclusion available.

### Google Search Console

1. Add the `https://www.farmermarkets.app` property at [search.google.com/search-console](https://search.google.com/search-console) and pick the **HTML tag** method.
2. Set `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` to the `content` value of the `google-site-verification` tag, redeploy, then press **Verify**. Same rule as above: unset means no tag.
3. Submit `https://www.farmermarkets.app/sitemap.xml` under **Sitemaps**.
4. The **Generative AI** performance report lives in *Performance → Search results*, split out as its own search-appearance type.

### IndexNow

IndexNow is a push protocol: instead of waiting to be crawled, we tell participating engines which URLs changed. Bing, Yandex, Naver, Seznam and Yep consume it — **Google does not**. It is the only push channel that covers the thousands of generated city and market pages.

The key file is served from the site root at `/f2a3b61ce1ab35eb413e148b37de3f80.txt` (the committed file `public/f2a3b61ce1ab35eb413e148b37de3f80.txt`, whose body is exactly the key). Engines fetch it to verify that a submission really came from the site owner.

```bash
npm run indexnow:ping -- https://www.farmermarkets.app/markets/some-market
npm run indexnow:ping -- --dry-run https://www.farmermarkets.app/markets/some-market   # print the payload, send nothing
cat urls.txt | npm run indexnow:ping                                                   # one URL per line on stdin
```

URLs are de-duplicated, resolved against the canonical origin, filtered to the canonical host, and POSTed to `https://api.indexnow.org/indexnow` in batches of at most 10,000. `200` means submitted and `202` means accepted with the key still pending validation; `400`, `403`, `422` and `429` are printed with the reason (bad payload, key not found at `keyLocation`, URLs off-host or key mismatch, rate limited).

**Data refreshes ping automatically.** After `npm run data:update` writes a new snapshot, it compares it to the previous one, collects the markets that were added or edited, expands them into their market pages plus the city and state hubs that list them (via `public/data/geo_index.json`) plus `/sitemap.xml`, and submits that list. Deleted markets are excluded — recrawling a 404 buys nothing. The ping happens after the files are on disk and every network or HTTP failure is logged as a warning, so a refresh never fails because an engine was unreachable. Set `INDEXNOW_DISABLE=1` to switch pings off entirely (tests set it themselves).

**Rotating the key** — the constant and the served file are two halves of one fact, so rotate them together (the procedure is also documented at the top of `scripts/lib/indexnow.mjs`):

1. Generate a key: `node -e "console.log(require('crypto').randomBytes(16).toString('hex'))"`.
2. Rename `public/<old>.txt` to `public/<new>.txt` and write the new key into it, with no trailing newline.
3. Update `DEFAULT_INDEXNOW_KEY` in `scripts/lib/indexnow.mjs` to match the filename.
4. Deploy before the next ping, so the key file is live when an engine verifies a submission.

For an emergency rotation without a code change, set `INDEXNOW_KEY` in the environment and upload the matching `<key>.txt` to the site root; the environment value wins over the constant.

## Measurement

Two halves: a baseline to compare against, and a smoke test that catches the regressions a baseline is too slow to notice.

### Baseline (August 2026 audit)

The numbers every later month is read against. They are the whole-property totals over the audit's 28-day window, before the T9–T19 work landed:

| Metric | August 2026 |
| --- | --- |
| Impressions | 7,023 |
| Clicks | 20 |
| CTR | 0.28% |
| Impressions at positions 6–10 | 2,215 (0.54% CTR) |
| Market-name queries | position 8–11 |
| City queries ("farmers markets in {city}") | position 40–80 |

Read as a diagnosis: the site already ranks for the market names it holds records for, and clicks are not following, so the near-term win is title and snippet quality on pages that already surface. City queries are a different problem — position 40–80 is not a CTR problem, it is a "these pages are barely in the index" problem, and the number to watch there is indexed-page count and impressions, not CTR.

### What to check monthly

**Google Search Console**

- **Performance → Search results**, filtered into query clusters rather than read as one number. Three clusters matter and they move for different reasons:
  - market-name queries (the query contains a market name) — average position and CTR; the baseline is position 8–11 with clicks not following;
  - city queries (`farmers markets in …`, `farmers market near …`) — impressions and position; the baseline is 40–80, so movement into the 20s is the signal that city pages are being taken seriously;
  - topic queries (SNAP/EBT, Saturday, hours, online ordering) — these have no baseline at all; the four topic pages are new, so any impressions are the whole result.
- **Performance → Search results → Generative AI**, the separate search-appearance type. Track it as its own series: impressions there and impressions in ordinary results move independently, and a page can gain one while losing the other.
- **Pages** (Indexing → Pages). The count that matters is *Indexed* against the ~14,000 URLs in the sitemap, and the reason breakdown underneath it. Two reasons are expected and fine — the deliberately unindexed thin city pages appear under "Excluded by 'noindex' tag", and the legacy redirects under "Page with redirect". Anything landing in "Crawled – currently not indexed" or "Discovered – currently not indexed" is the thing to investigate; that bucket growing month over month is the earliest warning that the city tier is being judged thin.

**Bing Webmaster Tools**

- **Performance → AI Performance**: citations and grounding queries. This is the only place either engine reports AI-answer inclusion directly — Google's Generative AI report gives you impressions, Bing gives you the queries and the pages actually cited. Note which page types get cited; the topic and city pages are the ones written to be extractable.
- **Sitemaps**: submitted against discovered URLs, which is the fastest way to spot a sitemap chunk that stopped being fetched.

### The smoke tests

`scripts/seo-smoke.mjs` opens a fixed sample of about 25 URLs and asserts, per URL, the things that break silently and cost months: title length and specificity, description present and free of the fragments that mean a field interpolated empty, exactly one self-referential canonical on the canonical host, a minimum internal-link count, JSON-LD that parses with no empty values, response size, and the correct robots directive for that page type — including the *presence* of `noindex` on the deliberately thin city pages and on 404s. It also checks the legacy redirects (numeric market IDs, `/markets/state/*`, uppercase paths) and the sitemap index and its chunks.

The sample is fixed and documented in the file, one entry per page shape the site serves — with-hours, no city placement, government provenance, freshness notice, unverified — so a failure names a real change rather than a different random draw.

```bash
npm run build
npm start &
npm run test:seo                                            # against localhost:3000
MARKET_BASE_URL=https://www.farmermarkets.app npm run test:seo   # against production
```

It prints a per-check pass/fail table and exits non-zero on any failure. `npm test` includes it, and it skips itself with a notice when nothing is listening, so the offline unit suites still run without a build. Setting `MARKET_BASE_URL` explicitly means you meant to hit a server, so an unreachable one fails loudly instead of skipping.

CI (`.github/workflows/ci.yml`) runs lint, `tsc --noEmit` and the offline tests, then builds, starts the server, and runs all three server-dependent checks — `test:seo`, `test:market-routes`, `test:topic-routes` — on every push to `main` and every pull request.

## Entity presence

`/about-the-data` is the page that documents the directory itself — every publisher with its record count, how records are normalized and validated, the refresh cadence, current coverage numbers, known limitations, how to report a correction, and the per-source licence terms. All of it is computed from the canonical dataset at build/ISR time by `src/lib/datasetPage.ts`, so the page cannot drift from the data. It carries a `Dataset` node whose `creator` references the `Organization` `@id` declared in `src/app/layout.tsx`, and whose `distribution` names the one publicly served market file. No `license` is emitted: the official sources carry different statements and the USDA records carry none, so there is no single licence to claim.

`Organization.sameAs` is built by `organizationSameAs()` in `src/lib/site.ts`. It always contains the public repository URL and adds whatever `NEXT_PUBLIC_ORG_SAMEAS` names, comma-separated. Only absolute `http(s)` URLs survive, duplicates collapse, and the key is omitted entirely if the list ever comes out empty.

`docs/entity-checklist.md` is the off-site companion: creating the Wikidata item (with the exact properties), OpenStreetMap and Overture/GERS engagement, USDA AMS options, what Bing Places does and does not do, social profiles, and honest guidance for community participation. Adding a Q-ID or profile URL to `NEXT_PUBLIC_ORG_SAMEAS` and redeploying is the only code-side step any of it needs.

## Analytics and discovery feedback

The deployed app sends the same normalized events to Vercel Web Analytics and Google Analytics 4. The bundled GA4 stream is `G-S2P5DZTJC8`; `NEXT_PUBLIC_GA_MEASUREMENT_ID` can override it per deployment. Both analytics providers load automatically on every production visit. Event coverage includes:

- `Market Search`, with a truncated query, result count, and selected country
- `Country Filter Changed`
- `Market Filter Changed` and `Market Filters Cleared`
- `Market View Changed`
- `Market Results Page Changed`
- `Map Marker Selected`
- `Market Detail Selected` and `Market Detail Viewed`
- `Official Market Website Opened` and `Market Directions Opened`
- `Approximate Location Resolved` or `Approximate Location Unavailable`, without latitude or longitude
- `Navigation Selected`
- `Discovery Popup Opened`, `Discovery Popup Dismissed`, and `Discovery Survey Response`, using non-identifying fields only

Search values that look like email addresses or phone numbers are replaced with `[redacted]`. The discovery modal can optionally collect a name, organization, email, phone number, and message. Those fields are sent server-side through Resend to the configured private inbox and are never included in Google or Vercel Analytics; analytics receives only answer IDs, counts, country filters, and boolean contact indicators. A `submitted` marker in browser storage prevents the modal from reappearing after a successful request. The site does not display a separate analytics consent banner. Event reporting is available in Vercel when Web Analytics and custom events are enabled, and in the configured GA4 property after deployment.

### PostHog

PostHog runs alongside Vercel Web Analytics and GA4 once `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` is set. `trackEvent()` in `src/lib/analytics.ts` sends every event listed above to it under the same name and properties, so the redaction rules above apply unchanged.

- **Client**: initialized once in `src/instrumentation-client.ts`. Pageviews, pageleaves, autocapture, web vitals, unhandled exceptions, feature flags, and surveys come from the SDK. Session replay follows the project setting in PostHog, with every form input masked.
- **Proxy**: the browser talks to `/ingest`, which `next.config.ts` rewrites to PostHog. That needs `skipTrailingSlashRedirect`, so `src/proxy.ts` now issues the trailing-slash redirect for page URLs itself.
- **Server**: `src/instrumentation.ts` reports request errors to Error Tracking, and `/api/submissions` records a `Submission Received` event with the submission type only.
- **Errors**: `src/app/global-error.tsx` reports render failures that reach the root boundary.
- **Bots**: most raw traffic is crawler fleets that run JavaScript. Browsers that declare themselves headless (`Lightpanda`, `HeadlessChrome`, `PhantomJS`, matched in `src/lib/automatedBrowser.ts`) never start PostHog or load the GA4 tag. For data recorded before that, the PostHog project's internal/test filter (on by default) also excludes `$raw_user_agent` containing `Lightpanda`. A second fleet sends a normal Chrome user agent and cannot be matched this way: in analysis, count a session as human only if it has a non-direct referrer, a click or outcome event, or lasts at least 10 seconds.

## Market organizer accounts

Organizers sign up with email and password (Better Auth, `src/lib/auth.ts`), confirm their email, and claim their market (`market_claims`). An admin approves the claim on `/admin`, which makes them the market's first owner (`market_managers`, `role` column). The team then edits the listing and uploads photos from `/dashboard/markets/[slug]`.

Claims are always reviewed. After that a market's team publishes on its own (see "Self-serve publishing" below). The review path is still what runs for a claimant whose claim is waiting, for a market an admin switched back to review, and for name, address and special date changes:

1. Edits are a `ListingEdits` object (`src/lib/listingEdits.ts`, one zod schema shared by the form, the server action and the admin diff). Submitting stores a pending `market_change_requests` row with only the sections that differ from the live listing, and emails `ADMIN_EMAILS`.
2. The admin compares before and after on `/admin/changes/[id]`. Approving merges the sections into `market_overrides` and refreshes the market, city and state pages; the organizer gets an email either way.
3. `marketService.getMarketBySlug` / `getMarketById` apply the published layer (`src/lib/marketOverrides.ts`) over the dataset record: `src/lib/organizerOverlay.ts` writes the edits as sourced `first_party` facts (source id `organizer`) plus the flat fields, then the record is mapped again, so hours, filters, highlights and JSON-LD all agree. `rawFromMarket` makes that possible without keeping raw records in memory; `data.test.ts` checks the round trip on every record.
4. Photos upload straight to Vercel Blob (`/api/organizer/photos` only issues a token to a manager of that market) and wait as `pending` in `market_photos` until approved. Rejected or removed photos are deleted from Blob.

Admins can edit any market from `/admin/markets/[slug]` with the same editor plus admin-only sections (name, street address, ZIP, location note, map pin, hide map). Admin edits publish immediately and leave an approved history row; "Reset to original data" removes a section from `market_overrides`. City and state are not editable because they decide which city page a market belongs on. A listing shows "kept up to date by the market organizer" only when the market has a verified organizer; otherwise the footer credits Farmer Markets.

Organizers also run their vendor season from `/dashboard/markets/[slug]/season` (`market_seasons`, `src/db/seasonsSchema.ts`):

1. **Seasons.** A market has one current season and at most one next season (partial unique indexes). A market with no season row reads as an unnamed current season and the row is written on the first save (`ensureCurrentSeason` in `src/lib/seasonsData.ts`). "Start next season" copies the form and categories; vendors can apply to it while the current season still sells. "Make it the current season" is one batch (`makeSeasonCurrent` in `src/lib/seasons.ts`): the old season becomes past, waiting and wait-listed applications move to the new season, and the public market page switches to the vendors approved for it.
2. **Application form.** Up to 25 questions per season (short answer, long answer, pick one, pick any, yes or no, number), each required or optional, in any order. A season with no saved form uses the starter questions in `src/lib/seasonRules.ts`.
3. **Categories.** A season can take every product category or only some, with an optional limit per category. A full category is a warning on the apply form and the desk, not a block, so the organizer can still make an exception.
4. **Wait-list.** A third decision beside approve and deny. The wait-list is ordered, the organizer can move vendors up and down, and "Give the spot" approves and emails in one tap.

**Reports, sales and SNAP.** `/dashboard/markets/[slug]/reports` is one screen with five short tabs (Summary, Sales, SNAP, Roster, Applied), date presets plus custom dates, and a print view at `/print/markets/[slug]/reports` (outside the dashboard shell so the whole page prints). Everything is keyed by market id and date (`src/db/salesSchema.ts`, migration `0016`), with no dependence on seasons or stalls:

- `market_sales_settings`: whether the market asks vendors for sales and which splits it asks for (cash, card, SNAP/EBT, tokens, other programs). No row means on, total only.
- `vendor_sales_reports`: one row per vendor, market and day. An organizer can enter a day for a vendor from `reports/enter`; the vendor sees it and can fix it.
- `market_token_issues` and `market_token_redemptions`: the booth log on `reports/tokens`, per market day: what the booth handed out (SNAP/EBT tokens, matching dollars, card tokens) and what each vendor turned in. The SNAP tab shows the running balance still out with shoppers.

Every table has a CSV button and "Download everything" returns one zip of all of them (`reports/export?table=<name>|all`, zip written by `src/lib/zipStore.ts`). CSV cells that start with `=`, `+`, `-`, `@`, tab or return are prefixed with `'` so a spreadsheet never runs them (`toCsv` in `src/lib/vendorRules.ts`). There are no payments, invoices or fees here: these are records the market keeps, not money the site moves.

A vendor's sales are private: only that vendor and the managers of that market can read them (site admins can too, through the organizer screens), never the public and never another vendor. `src/lib/marketSales.ts` checks `canManageMarket` in every market-wide function and the export route answers 404 to anyone else. The maths and parsing are pure functions in `src/lib/salesRules.ts` (`bun run test:sales`); `bun run test:sales:db` runs against a database and proves another vendor and a manager of a different market get nothing. It only runs when `RUN_SALES_DB_TESTS=1` and `SALES_DB_TEST_HOST` names a host that `DATABASE_URL` contains, so it cannot touch production by accident.

### Teams and roles

A market has a team (`market_managers`) with three roles, defined in `src/lib/marketRoles.ts`:

| Role | Can do |
| --- | --- |
| Owner | Everything, including the team. Existing managers became owners. |
| Manager | Everything except the team: listing, photos, updates, vendors. |
| Helper | Look, and market-day tasks. Cannot change anything else. |

An owner invites people by email from `/dashboard/markets/[slug]/team` (`market_team_invites`). The invited person opens `/dashboard/join/<id>`, signs in with that same email, and accepts. Owners change roles, remove people and hand over ownership; anyone can leave. A market always keeps at least one owner, enforced in the SQL of each update in `src/lib/teams.ts`. Caps: 25 people, 20 invitations a day, one resend per invitation.

Every permission check goes through one helper, `src/lib/marketAccess.ts`:

```ts
const access = await marketAccess(user, market.id);
if (!access.can('manage')) return { ok: false, error: 'You do not manage this market.' };
```

Permissions are `view`, `market_day`, `manage` and `team`. `canManageMarket` in `src/lib/organizer.ts` is `can('manage')`, so every existing screen already keeps helpers out. A screen helpers should reach asks for `view` or `market_day`. Helpers get a read-only market home (days, approved vendors) and the team list.

### Self-serve publishing

Once a claim is approved, edits from owners and managers go live as they are sent (`publishesDirectly` in `src/lib/organizer.ts`): listing sections merge into `market_overrides` with an approved history row, photos are stored as approved, and shopper updates post as before. Name, address and special dates (`ADMIN_ONLY_SECTIONS`) still wait for an admin, as do claims and vendor profiles.

Each self-published change writes a `market_audit_log` row with before and after. Admins read them on `/admin/activity` and undo any of them in one tap (`revertAuditEntry` in `src/lib/marketAudit.ts`): a listing undo puts back exactly what the override layer held for those sections, a photo undo takes the photo down or puts it back, an update undo unpublishes it. The "Review this market's edits first" switch on `/admin/markets/[slug]` (`market_settings.review_required`) sends one market's edits and photos back through the review queue.

### Roster import

On `/dashboard/markets/[slug]/roster` an organizer pastes rows from a spreadsheet or uploads a CSV. `src/lib/rosterImport.ts` (pure, tested by `bun run test:teams`) splits the table, guesses which column is the business name, email and products, and the organizer confirms. Each vendor gets one email with a personal link, `/invite/<token>` (`market_vendor_invites`; only a hash of the token is stored). The vendor signs in with an emailed code and accepts with name and products prefilled; that creates their vendor profile for admin review and an application to the market marked as invited by it. Nothing is created for a vendor who does not accept. The roster page shows who accepted, offers one resend, and approves every accepted vendor whose profile is live in one tap. Caps: 150 rows per import, 600 invitations per market, 300 emails a day, addresses validated and deduplicated.

### Setup checklist and notifications

A newly claimed market's card on `/dashboard` shows a short setup list with progress (`src/lib/setupChecklist.ts`): check the listing, add a photo, bring vendors (import or copy the apply link), invite a teammate. Steps tick themselves when the thing exists; the list hides when done or dismissed (`market_settings`).

The bell in the dashboard shell (`src/components/dashboard/NotificationBell.tsx`) lists in-app notifications with unread state for organizers, vendors and admins. Anything can add one through `src/lib/notify.ts`:

```ts
await notify({ to: userId, kind: 'application_decided', title: 'Riverside Market approved your application', href: '/vendor/markets', marketId });
await notifyMarketTeam(market.id, { kind: 'application_new', title: 'New vendor application', href });
```

`notify` never throws and an unread notification with the same kind, link and recipient is replaced, not repeated. It is in-app only; it sends no email.

Bulk views (`/markets`, topic pages, near-me, sitemap, `llms.txt`) read the dataset directly and pick up organizer edits at the next deploy, when the build reads every published layer in one query. Every page, server action and route checks the session itself (`requireOrganizer`, `requireAdmin` in `src/lib/organizer.ts`); `src/proxy.ts` only redirects visitors with no session cookie.

### Vendor paperwork

`/dashboard/markets/[slug]/vendors/paperwork` has two tabs. It is reached from the Vendors screen, and admins can open it for any market, so markets with no organizer are covered too.

- **Rules.** A library of common documents grouped by what a vendor sells (eggs, meat, dairy, prepared food, cottage food, alcohol, plants and so on, plus liability insurance). One switch turns a rule on and saves it. A rule applies to everyone or only to vendors selling certain products, and can ask for an expiry date. Rules are the same checklist items as before (`market_vendor_checklists.items`) with two optional fields, `applies_to` and `needs_expiry`; items saved before this have neither and still apply to everyone.
- **Board.** Every vendor at the market in one of five groups, worst first: expired, missing, waiting for review, expiring soon (30 days), all good. Filter by group, search by name, tap through to the review screen, or tap "Ask for it" to email the vendor a list of what is owed (`vendor_document_requests`, at most once a day per vendor). The vendor roster shows a small "Expired paperwork" badge next to approved vendors. The badge and the board are organizer and admin only; nothing about paperwork is public.

`vercel.json` schedules `/api/cron/paperwork-reminders` daily at 14:00 UTC. Each run emails vendors whose documents expire in 30 days, in 7 days, or today (a missed day is caught up on the next run), and early each week (Monday, or Tuesday if Monday was missed) sends each organizer a digest of what needs attention; markets with no organizer go to `ADMIN_EMAILS` in one digest. Every send is claimed first in `compliance_reminders` (kind, subject, period), so running the job twice sends nothing twice. Dates are UTC. Outside production, `?date=YYYY-MM-DD` and `?digest=force` help with testing; pair them with `ORGANIZER_EMAIL_LOG_ONLY=1`.

The status rules are pure functions in `src/lib/complianceRules.ts` (tested in `bun run test:vendors`); `src/lib/compliance.ts` holds the database side. Tables are in `src/db/schemaCompliance.ts`, migration `drizzle/0015_license_rules.sql`.
### Stalls, assignments and check-in

`/dashboard/markets/[slug]/stalls` is one screen with three short tabs, built for a phone. Admins reach it for any market.

1. **Layout.** Rows of stalls (`market_stall_layouts`, one JSON document per market). Adding a row numbers its stalls on its own (A1, A2 ...); each stall can be renamed, resized and marked with power, shade, water, corner or vehicle space, plus a note. An optional second step puts the rows on the real map: they start beside the market's pin and the organizer drags a row to move it and drags its far end to turn it. It is the same MapLibre style as every other map on the site.
2. **Assign.** `stall_assignments` holds two kinds of row: a repeating default keyed by market and weekday, and one-day changes keyed by market and date (a null vendor means "empty that day"). `resolveDay` in `src/lib/stallRules.ts` adds them up, so nothing depends on a seasons table. Putting a vendor in a taken stall swaps the two. "Fill empty stalls" places every approved vendor who applied for that weekday and has no stall, and never moves anyone already placed. Vendors who still need a stall and empty stalls show at the top.
3. **Check in.** The day's vendors in stall order with one tap for here or not here, and "Everyone else is here" for the rest. `market_attendance` keeps one row per market, vendor and day with what the vendor said and what the organizer saw. The log under the list counts, per vendor, the days they came, called off or did not show; a no-show is an absence the vendor had not told the market about. Check-in opens on the day itself, and past days can be corrected.

`/stall-sheet/[slug]?day=YYYY-MM-DD` is the printable sheet for a day (stall, vendor, what they sell, stall notes, a tick box).

Shoppers see the result on the market page: who is there on the next market days, a stall map (or the rows as a grid when the layout is not on the map), and a search by product or vendor name that links to vendor pages. Market pages stay static with ISR. The page only reads a build-shared flag (`src/lib/stallsLayer.ts`: does this market have a layout) and the section itself loads `GET /api/markets/[slug]/stalls`, which the CDN caches for a minute. That response carries stall labels, approved vendors' public names and products, and who called off; no notes, contacts or attendance history.

The rules are pure functions in `src/lib/stallRules.ts` with tests (`bun run test:stalls`); `src/lib/stalls.ts` holds the database logic and checks `canManageMarket` or vendor ownership on every call.

## Vendor accounts

Vendors (farms, bakers, makers) sign in with the same emailed code and work in `/vendor`. One account has one vendor business (`vendors`), and the same account can also manage markets as an organizer.

1. **Profile.** The vendor fills in a `VendorProfile` (`src/lib/vendorProfile.ts`: name, what they sell, about, links, public contact, up to 7 photos). Sending it stores it in `vendors.proposed` and emails `ADMIN_EMAILS`. An admin compares before and after on `/admin/vendors/[id]`; approving copies it to `vendors.profile`, which is the only thing public pages read. A live profile stays up while a change waits. The page address `/vendors/<slug>` is set at the first approval and never moves.
2. **Markets.** Picking a market creates a `vendor_applications` row. A vendor a market invited from its own list (`/invite/<token>`, see "Roster import" above) gets the profile and the application in one tap. The market's organizer decides it on `/dashboard/markets/[slug]/vendors`; a market with no organizer on the site falls to `/admin/review`. Admins can always decide. An organizer only sees an application once the vendor's profile has been approved, so strangers cannot reach organizers. An organizer's approval shows "Confirmed by the market" publicly. Applications belong to a season (`vendor_applications.season_id`, unique per vendor, market and season; a null season reads as the current one). The form asks the market's own questions and the category the vendor applies under; answers are stored on the application and offered as suggestions on the next market that asks the same question. The decision can also be a wait-list place, and the vendor sees their number in line. When the market opens its next season, a vendor who was approved before gets an "Apply again" button on `/vendor/markets` that copies last season's answers, category, days and still valid documents; it only opens the form when a required question has no earlier answer.
3. **Documents.** Each organizer sets a checklist for their market (`market_vendor_checklists`). Vendors upload a file once to their locker (`vendor_documents`) and attach it wherever it is asked for (`vendor_document_submissions`); the organizer approves or denies each one with a note. A vendor is only asked for the rules that match what they sell (see Vendor paperwork above). `/vendor/documents` opens with "What your markets still need": every owed item across their markets, with one tap to reuse a document already in the locker; using it for one market attaches it to the same rule at their other markets. Replacing a document keeps the same `vendor_documents` row, so every market gets the new copy, moves the old file to `vendor_document_versions` (shown as History), and sends it back to each market for review. Files live in a separate private Blob store and are only served by `/api/vendor/documents/[id]`, to the vendor, an admin, or an organizer of a market the document was sent to.
4. **Public pages.** `src/lib/vendorLayer.ts` reads every approved vendor once per render (once per build). Market pages show account vendors first in the Vendors section and hide an organizer-typed entry with the same name (`mergeVendorRoster` in `src/lib/vendorRules.ts`). A vendor is listed at a market only when the profile is approved, not taken down, and that market's application is approved for the current season (`inCurrentSeason` in `src/lib/seasonsSql.ts`).
5. **Sales.** After each market day a vendor reports what they sold on `/vendor/sales`: pick the day, type a total, save. Splits (cash, card, SNAP/EBT, tokens, other programs) show only when the market asks for them, and "I was not there" records a day off. The vendor home page gently reminds them about the last market day they have not reported. Past entries can be fixed or removed, and the page shows their own history with a simple bar chart. Reporting is open only at markets where the vendor is approved and the market has it switched on. The form says who can see the numbers: the vendor and that market's managers, nobody else (see "Reports, sales and SNAP" above).
6. **Outreach.** `/admin/vendors` lists every vendor with a CSV download and an invite form; `/admin/vendors/announce` emails vendors through Resend with a one-click unsubscribe (organizers email their own vendors, see [Organizer messages to vendors](#organizer-messages-to-vendors)); the outreach bot can set vendors up through `POST /api/bot/vendor-access` (`docs/vendor-bot.md`).
7. **Market days.** `/vendor/market-days` lists the upcoming days of every market that approved the vendor. Each day starts as "expected" when the application names that weekday, and one tap says coming or not coming, with an optional note for the organizer. The vendor's stall for the day shows there once the organizer has assigned one, with a link to the public stall map (`/markets/<slug>?stall=<id>#stall-map`) and a share button.
8. **Notifications.** The bell in the vendor area shows decisions on the profile and on each application (`src/lib/notify.ts`).

The rules (who decides, who may open a document, when a vendor is public) are pure functions in `src/lib/vendorRules.ts` with tests (`bun run test:vendors`); the season, question, category and wait-list rules are in `src/lib/seasonRules.ts` (`bun run test:seasons`). `src/lib/vendors.ts` holds the database logic: every action loads rows by id and owner, and every decision starts with a guarded update because the neon-http driver has no interactive transactions.

## Organizer messages to vendors

A market's organizer can email their vendors from `/dashboard/markets/[slug]/messages`. The organizer picks a group, writes a subject and a plain-text message, checks the preview and sends. Four starters (closed for weather, reminder for this week, welcome, paperwork reminder) open already filled in, so they send in two taps. Code: `src/lib/marketMessages.ts` (database logic), `src/lib/messageRules.ts` (pure rules, `bun run test:messages`), tables in `src/db/schemaMessages.ts`.

- **Who gets it.** Everyone approved, applicants waiting, vendors with paperwork to finish, by product, by market day, or hand-picked. The server works the recipients out from the group; it never takes a list from the form, so only vendors with an approved or waiting application at that same market can be reached. There is no wait-listed group yet because applications have no such status.
- **Delivery.** One `market_messages` row per message and one `market_message_recipients` row per vendor. Email goes through Resend as "Market name via Farmer Markets", with the organizer's own email as reply-to, so replies never touch the site. Resend's webhook (`/api/webhooks/resend`, Svix signature checked against `RESEND_WEBHOOK_SECRET`, stale or unsigned requests refused) moves each recipient through sent, delivered, opened or bounced. The organizer sees the counts and each vendor's status on the message.
- **Vendors.** Every message also shows in `/vendor/messages`, emailed or not, with an unread count in the menu. Each email has a "Stop emails from this market" link (and one-click unsubscribe headers). A vendor can also switch a market's email off and on from that screen.
- **Guard rails.** Five messages and 1,000 vendors addressed per market in any 24 hours; the same message cannot repeat within ten minutes. Opt-outs are honored for every message, closure notices included: the organizer writes free text, so the site cannot vouch that a message is a service notice and not promotion. A spam complaint switches that market's email off for that vendor. No attachments and no HTML; everything typed is escaped. `/admin/messages` lists everything sent and can pause a market's sending.
- **Channels.** `src/lib/messageChannels.ts` is the only code that knows about email. Adding SMS means one more channel there and a phone number on the recipient.

Setup in Resend (once): add a webhook to `https://www.farmermarkets.app/api/webhooks/resend` for the `email.sent`, `email.delivered`, `email.opened`, `email.bounced`, `email.complained` and `email.failed` events, put its signing secret in `RESEND_WEBHOOK_SECRET`, and turn on open tracking for the sending domain (without it nothing ever shows as opened). To try it locally with no real email, set `ORGANIZER_EMAIL_LOG_ONLY=1`, send a message, and replay an event against the id printed in the log: `node --env-file=.env.local scripts/simulate-resend-webhook.mjs <id> delivered http://localhost:3000`.

## Project Structure

```text
src/
  app/
    api/markets/              Market list and market detail API routes
    api/discovery/            Validated server-only Resend contact submissions
    (site)/                   Public pages; layout.tsx adds the header, footer and visitor prompts
      markets/                Market listing, detail, and state pages
      about/                  Static about page
      about-the-data/         Data provenance page and its Dataset JSON-LD
      privacy/                Static privacy page
      terms/                  Static terms page
      page.tsx                Homepage
    (app)/                    Signed-in areas, each with its own dashboard shell
      dashboard/              Market organizers
      admin/                  Site admin
    (auth)/                   Sign in, sign up and password pages in a plain centered layout
    layout.tsx                Root layout: html and body, metadata, fonts, analytics (no visible chrome)
    not-found.tsx             Public 404, wrapped in the site header and footer itself
    robots.ts                 robots.txt generation
    sitemap.ts                sitemap.xml generation
  components/                 App components and shared UI primitives
  hooks/                      Client hooks such as geolocation
  lib/                        Data access, API client, filters, and utility helpers
public/
  data/farmers_markets.json   Canonical consolidated market dataset
  data/geo_index.json         Derived geographic navigation index
  *.png, *.svg, *.ico         Icons, map markers, and social assets
data/
  government-market-sources.json
                              Official source registry and safety thresholds
  sources/                    Lossless upstream snapshots and source manifest
  enrichment/                 Reviewable per-market research batches
    archive/                  Checksummed full-market and website audit archives
scripts/
  update-government-markets.mjs
                              Fetch, normalize, validate, and atomically write data
  check-government-markets.mjs
                              Validate snapshot provenance, counts, and checksum
  build-market-enrichment.mjs Validate and compile research batches in memory
  build-consolidated-markets.mjs
                              Build and loss-check the canonical market file
  check-data-freshness.mjs    Fail when either source snapshot is too old
.github/workflows/
  update-government-markets.yml
                              Monthly official data refresh
  data-freshness.yml          Weekly staleness check for both snapshots
```

## Data Source

The API reads one canonical market file:

- `public/data/farmers_markets.json` contains all legacy USDA and official-government records with every verified enrichment, citation, rich fact, provenance block, and audit disposition embedded.
- `data/sources/legacy_markets.json` is the refreshable USDA input.
- `data/sources/government_markets.json` and its manifest are the refreshable official-government inputs.
- `data/enrichment/` retains reviewable research and audit evidence used to rebuild the canonical file.

Run `npm run data:consolidate` after changing a source or research batch. The
builder verifies that all 9,132 source rows remain present and that every
enrichment source, rich fact, and audit record survives the consolidation.
The large completed audit workspaces are stored as checked tar+gzip archives;
the canonical builder reads the audit ledger directly from the archive. Run
`npm run data:archives:restore` before continuing either audit, then
`npm run data:archives:refresh` to validate and rearchive the updated folders.

Every generated record identifies its official publisher, dataset, source record, catalog URL, data URL, and license in `provenance`. The companion manifest records each source's last retrieval result and record count, plus a SHA-256 checksum for the complete snapshot.

The enabled official sources cover Ontario, New York State, the District of Columbia/DMV program feed, California WIC-authorized farmers' markets, Lyon, Toulouse, Brussels, Dún Laoghaire-Rathdown, Upper Hutt, Hong Kong FEHD public markets, and Singapore NEA hawker centres. California, Dún Laoghaire-Rathdown, and Upper Hutt are explicitly local or program subsets rather than complete national directories. Alberta remains registered but disabled until its downloadable resource can be parsed and monitored reliably.

The shared schema also accommodates official local-food places that are not producer-only farmers markets. Their category is preserved in `organization.types`, for example `Public food market`, `Food cooperative pickup`, `Community garden`, or `Hawker centre and public market`.

Important normalized fields include:

- `id`, `slug`, and `name`
- address, city, state, ZIP code, and coordinates
- season, market days, vendor count, and site type
- products and product categories
- production methods such as organic or naturally grown
- payment methods, SNAP, WIC, SFMNP, and FMNP support
- amenities such as parking, restrooms, accessibility, and pet friendliness
- contact details, websites, online ordering, CSA, and delivery information

If the source data changes, confirm that each record still has a stable `name` and preferably a stable `slug`. Records without a slug are assigned one with `generateSlug()`.

### Monthly update behavior

The GitHub Actions workflow runs monthly, at 08:17 UTC on the 1st, and can also be started manually. It:

1. Fetches every enabled government source with timeouts and retries.
2. Normalizes source-specific fields and groups duplicate operating-day rows.
3. Rejects invalid coordinates, duplicate IDs/slugs, counts below the configured minimum, and suspicious drops versus the previous snapshot.
4. Retains the last good records for an individual failed source while allowing healthy sources to update.
5. Runs parser tests, checksum validation, and the production build before committing generated files.
6. Keeps a market's id and URL when its source reissues record ids but the market is plainly the same (same name and place).
7. Warns on a partial run, and fails and opens the issue "Official data refresh is failing" when any step errors or a source fails two runs in a row. A weekly check (`.github/workflows/data-freshness.yml`) also opens "Market data is stale" when either snapshot is older than its limit. Thresholds and what to do: [docs/data-refresh.md](docs/data-refresh.md).

To test with pre-downloaded payloads instead of network requests, name the fixture files as listed in the source registry and run:

```bash
node scripts/update-government-markets.mjs --fixtures-dir /absolute/path/to/fixtures
```

### Legacy USDA refresh

#### Upstream availability

The legacy snapshot was long treated as unrefreshable, on the assumption that the USDA Local Food Portal had been decommissioned. That assumption was wrong, and it is worth recording why it looked true: `https://www.usdalocalfoodportal.com/` sits behind a load balancer that answers **403** to any unrecognised user agent, so every scripted probe reported the site as dead.

What is actually available today:

| Source | Status | Usable? |
| --- | --- | --- |
| `usdalocalfoodportal.com` bulk export | Live, keyless, ~18 MB JSON | **Yes** — this is what the refresh uses |
| `usdalocalfoodportal.com/api/farmersmarket/` | Live, returns `"apikey error"` | No — needs a key obtained by registration |
| data.gov "National Farmers Market Directory" | Dataset not resolvable via the CKAN API | No |
| ArcGIS `National_Farmers_Market_Directory` feature service | Live, but an Esri training copy snapshotted March 2020 | No — as stale as what we already had |

The refresh therefore reads the same keyless endpoint the directory's own CSV export button calls:

```
https://www.usdalocalfoodportal.com/api/download_by_directory/?directory=farmersmarket
```

Two practical notes for whoever maintains this. A browser `User-Agent` is required or the balancer returns 403 — the endpoint is public and unauthenticated, so this is a compatibility workaround, not an access-control bypass. And the endpoint builds the export on demand and intermittently answers 504 for a run of consecutive requests before recovering; the script retries five times with escalating backoff and requests `Accept-Encoding: identity`, which is markedly more reliable than Node's default `gzip`.

#### What the refresh does

Records are matched on `listing_id`, which is exactly the `id` on our legacy records — 6,822 of the original 6,832 matched, so this is a true refresh rather than a re-import.

The merge is deliberately conservative, because the bulk export is a *reduced* projection of the directory: it carries no contact details, no season or day schedules, no product item lists, and no parsed city/state/ZIP, all of which our snapshot does carry from the original richer export. Overwriting wholesale would destroy data. So the refresh writes only these fields and leaves everything else untouched:

`last_updated`, `name`, `location.address`, `location.coordinates`, `location.description`, `location.site_type`, `location.indoor_outdoor`, `organization.description`, `products.production_methods`, `payment.food_assistance.snap_option`.

`slug` is never regenerated for an existing record — the URL is a promise. A value is never cleared: an absent upstream field means "not exported", not "deleted".

`last_updated` is always mirrored from the upstream `update_time` and is **never** set to "now". Freshness affects both search ranking and AI-engine citation, but engines detect and discount cosmetic timestamp bumps — so a corrected address on a record the USDA did not re-date fixes the address and leaves the date alone.

Comparison is normalization-aware. The original export encoded CR as `_x000d_`, rounded coordinates, inserted a comma before the ZIP, and wrote `"Unknown"` where upstream had null. Comparing raw values marks 6,646 of 6,781 genuinely-unchanged records as changed; stripping that layer first is what makes **a second run a true no-op**, which is the property worth protecting if you modify this script.

#### Closed and delisted markets

A record the upstream no longer lists is **flagged, never deleted**: it gets `unverified: true`, and the market page renders an honest notice saying the listing is no longer published in the USDA directory and may be closed.

This is the chosen policy, over excluding the record or returning 410. The directory is self-reported, so a listing can vanish because nobody renewed it rather than because the market closed; the page still carries real value for someone searching that market by name, and deleting it would throw away a working URL on weak evidence. Honest labelling beats both silent staleness and premature deletion. Nothing is `noindex`ed.

The same notice logic (`src/lib/freshness.ts`) independently flags any record whose `last_updated` is more than four years old, whichever dataset it came from.

If the upstream ever returns drastically fewer listings than the snapshot holds, that is a broken upstream rather than a mass extinction, and the script refuses to write at all instead of flagging thousands of records.

#### Refresh cadence

Step by step, including what to commit: [docs/data-refresh.md](docs/data-refresh.md). The weekly freshness check opens an issue when the snapshot is more than 180 days old.

Run the refresh **in early spring, before the seasonal search-volume spike**, and again mid-season:

1. **February–March** — the main pass. Markets update their listings ahead of opening day, so this is when upstream churn is highest and when the refreshed data has the longest runway before query volume peaks.
2. **June–July** — a mid-season pass to catch markets that registered late.
3. Ad hoc whenever the delisted count looks unusual.

The recommended sequence:

```bash
npm run data:update-legacy -- --dry-run   # review the report first
npm run data:update-legacy                # apply, and ping IndexNow
npm run data:geo                          # rebuild the geo index for added records
npm test && npm run build
```

Each run writes `scripts/legacy-refresh-report.json` with per-record `updated` / `added` / `delisted` / `relisted` detail and a per-field change tally. It is a per-run artifact and is gitignored, not a source of truth. Changed market, city, state, and sitemap URLs are pushed to IndexNow automatically; `INDEXNOW_DISABLE=1` turns that off, and a ping failure never fails the refresh.

## Routes

| Route | Description |
| --- | --- |
| `/` | Homepage with discovery content, popular markets, and FAQ. |
| `/markets` | Searchable and filterable market directory. |
| `/markets/[slug]` | Individual market detail page. |
| `/markets/state/[state]` | State-specific market listing page. |
| `/sign-up`, `/sign-in`, `/forgot-password`, `/reset-password` | Market organizer accounts (Better Auth, email and password). Noindex. |
| `/invite/<token>` | A vendor accepts a market's roster invitation. Noindex. |
| `/dashboard` | Organizer home: managed markets, claims, and `/dashboard/claim`, `/dashboard/markets/[slug]` (listing editor and photos), `/dashboard/markets/[slug]/reports` (reports, sales, SNAP log, CSV exports), `/dashboard/settings` (profile, password, email updates; `/dashboard/account` redirects there), `/dashboard/help`, `/dashboard/about`. Noindex. |
| `/admin` | Admin dashboard: overview, review queue (`/admin/review`), every market (`/admin/markets`, edit any market and publish immediately), organizer accounts (`/admin/organizers`), read-only settings (`/admin/settings`) and help (`/admin/help`). Only `ADMIN_EMAILS`; everyone else gets a 404. |
| `/about` | About page. |
| `/about-the-data` | Sources, processing, refresh cadence, coverage numbers, limitations, and licence terms, with `Dataset` JSON-LD. Every number is computed from the current data at build/ISR time. |
| `/privacy` | Privacy policy. |
| `/terms` | Terms page. |
| `/robots.txt` | Generated robots rules. |
| `/sitemap.xml` | Generated sitemap including market URLs. |

## API

### List Markets

```http
GET /api/markets
```

Supported query parameters:

| Parameter | Description |
| --- | --- |
| `page` | Page number. Defaults to `1`. |
| `limit` | Results per page. Defaults to `50`. |
| `search` | Matches market name, city, or state. |
| `state` | Filters by exact state name, case-insensitive. |
| `lat` | User latitude for distance sorting. |
| `lon` | User longitude for distance sorting. |

Example:

```bash
curl "http://localhost:3000/api/markets?search=austin&limit=10"
```

Response shape:

```json
{
  "data": [],
  "pagination": {
    "total": 0,
    "page": 1,
    "limit": 10,
    "totalPages": 0
  }
}
```

### Get Market By Slug

```http
GET /api/markets/[slug]
```

Example:

```bash
curl "http://localhost:3000/api/markets/sample-market-slug"
```

Response shape:

```json
{
  "data": {
    "id": "1",
    "slug": "sample-market-slug",
    "name": "Sample Market"
  }
}
```

## Development Notes

- `src/lib/api.ts` contains the shared client-side API helpers and the `FarmerMarket` type used by client components.
- `src/app/api/markets/data.ts` contains the server-side JSON loading, normalization, filtering, pagination, and distance sorting logic used by API routes.
- `src/lib/data.ts` is a compatibility adapter used by server components.
- Leaflet map components are loaded dynamically on the client to avoid server-side rendering issues.
- The app intentionally marks key pages as dynamic and disables fetch caching because market data is read through local API routes.

## Deployment

The app is ready for a standard Next.js deployment. Vercel is the simplest target because the project already uses Next.js App Router conventions and `@vercel/analytics`.

For production:

1. Build with `npm run build`.
2. Set `NEXT_PUBLIC_API_BASE_URL` only if server-side API requests should use a fixed origin.
3. Deploy the full app, including the `public/data/farmers_markets.json` dataset and public assets.

## Maintenance Checklist

- Run `npm run build` before publishing app changes.
- Run `npm run test:data` and `npm run data:check` after changing the source registry or any parser.
- Verify `/markets`, `/markets/[slug]`, `/about-the-data`, `/api/markets`, `/sitemap.xml`, and `/robots.txt` after data or routing changes.
- Run `npm run test:seo` against a build after any change to metadata, JSON-LD, routing, or redirects — CI does it too, but it is the fastest local check that a page is still fit to index.
- Once a month, read GSC and Bing WMT against the August 2026 baseline. See [Measurement](#measurement).
- `/about-the-data` needs no editing when the data changes: its counts, source list, licence list, and date range are all recomputed from the canonical file. It does need editing if the refresh cadence or the processing rules change.
- Keep the market dataset schema aligned with the normalization logic in `src/app/api/markets/data.ts`.
- Update SEO copy and canonical URLs if the production domain changes from `farmermarkets.app`.
