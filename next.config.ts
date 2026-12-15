import type { NextConfig } from "next";
import { withPostHogConfig } from "@posthog/nextjs-config";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { cpus } from "node:os";
import { join } from "node:path";
import { POSTHOG_ASSETS_HOST, POSTHOG_HOST, POSTHOG_PROXY_PATH } from "./src/lib/posthogConfig.ts";
import { TOPIC_SLUGS, topicPath, topicRedirectSources } from "./src/lib/topicSlugs.ts";

/**
 * Deterministic build id, derived from the application source (not the data).
 *
 * Next's default build id is random, which makes every page's HTML and RSC
 * payload differ between two builds of identical code — so a deploy re-uploads
 * all ~14k prerendered pages (~2.5 GB) even when nothing changed. Deriving the
 * id from the app source keeps unchanged pages byte-identical across builds,
 * letting Vercel's upload dedup skip them. Data-only refreshes then upload
 * only the pages whose content actually changed.
 *
 * The dataset (`public/data`) is deliberately excluded: a data refresh must
 * NOT rotate the id (that would dirty every page), and it does not need to —
 * the id's job is cache-busting client JS, which only changes with source.
 */
function hashAppSource(): string {
  const hash = createHash("sha256");
  const roots = ["src", "package.json", "bun.lock", "next.config.ts", "tsconfig.json"];

  const walk = (path: string) => {
    const stats = statSync(path, { throwIfNoEntry: false });
    if (!stats) return;
    if (stats.isDirectory()) {
      for (const entry of readdirSync(path).sort()) walk(join(path, entry));
      return;
    }
    hash.update(path);
    hash.update(readFileSync(path));
  };

  for (const root of roots) walk(root);
  return hash.digest("hex").slice(0, 21);
}

/**
 * State hubs and city pages moved from `/farmers-markets/{state}[/{city}]` to
 * the site root (`/new-york`, `/new-york/brooklyn`) in October 2026. Every old
 * URL 308s to its new one in a single hop, here rather than in a route so the
 * redirect never costs a render.
 *
 * Topic pages live at `/markets/{topic}`. The four that existed before
 * November 2026 were at `/farmers-markets/{topic}`; the move also added
 * `near-me`, `year-round` and the other weekdays, which the state pattern
 * below would otherwise send to a root path (`/near-me`) that 404s. Every
 * topic slug therefore 308s from both `/farmers-markets/{topic}` and
 * `/{topic}` straight to `/markets/{topic}`, and those slugs are carved out
 * of the state pattern. The old route also accepted a state's 2-letter code
 * (`/farmers-markets/ny`); those get explicit entries so they land on the
 * slug directly instead of on a root-level `/ny`.
 */

function geoPageRedirects() {
  const geoIndex = JSON.parse(readFileSync("public/data/geo_index.json", "utf8")) as {
    states: { code: string | null; slug: string }[];
  };
  const codeRedirects = geoIndex.states
    .filter((state) => state.code && state.code.toLowerCase() !== state.slug)
    .map((state) => ({
      source: `/farmers-markets/${state.code!.toLowerCase()}`,
      destination: `/${state.slug}`,
      permanent: true,
    }));

  const topicRedirects = TOPIC_SLUGS.flatMap((slug) =>
    topicRedirectSources(slug).map((source) => ({
      source,
      destination: topicPath(slug),
      permanent: true,
    }))
  );

  return [
    ...topicRedirects,
    { source: "/farmers-markets", destination: "/markets", permanent: true },
    ...codeRedirects,
    {
      source: `/farmers-markets/:state((?!(?:${TOPIC_SLUGS.join("|")})$)[^/]+)`,
      destination: "/:state",
      permanent: true,
    },
    {
      source: "/farmers-markets/:state/:city",
      destination: "/:state/:city",
      permanent: true,
    },
  ];
}

/**
 * Market slugs that a data refresh retired (a source re-keyed its records or
 * dropped a market), each pointing at the same market's new page or the city
 * it was listed in. Written by `scripts/build-slug-redirects.mjs`, and by
 * hand for duplicates folded into one page (data/overrides/merged-markets.json).
 * These answer with a 301, which operators ask for by name when they merge
 * listings; the URL-scheme moves above stay 308.
 */
function marketSlugRedirects() {
  let file: { redirects?: Record<string, string> } = {};
  try {
    file = JSON.parse(readFileSync("data/slug-redirects.json", "utf8"));
  } catch {
    return [];
  }
  return Object.entries(file.redirects ?? {}).map(([slug, destination]) => ({
    source: `/markets/${slug}`,
    destination,
    statusCode: 301 as const,
  }));
}

const nextConfig: NextConfig = {
  generateBuildId: async () => hashAppSource(),
  async redirects() {
    return [
      // Redirect farmermarkets.vercel.app to www.farmermarkets.app, excluding
      // API routes so cron and webhooks keep working. Preview deployments
      // (farmermarkets-<hash>.vercel.app) are not affected.
      {
        source: "/:path((?!api/.*).*)*",
        destination: "https://www.farmermarkets.app/:path*",
        has: [{ type: "host", value: "farmermarkets.vercel.app" }],
        permanent: true,
      },
      // The share card's old address, which market pages named in their
      // JSON-LD until Dec 2026 and which 404'd once the page moved into the
      // `(site)` route group. Search engines still hold it.
      { source: "/markets/:slug/opengraph-image", destination: "/markets/:slug/card", permanent: true },
      ...geoPageRedirects(),
      ...marketSlugRedirects(),
    ];
  },
  async headers() {
    return [
      // Vercel preview deployments and the production vercel.app domain should
      // not be indexed. The canonical domain (www.farmermarkets.app) is not
      // affected by this rule.
      {
        source: "/:path*",
        has: [{ type: "host", value: ".*\\.vercel\\.app" }],
        headers: [
          {
            key: "X-Robots-Tag",
            value: "noindex, nofollow",
          },
        ],
      },
    ];
  },
  // PostHog is reached through a first-party path so ingestion survives
  // blockers that match posthog.com. The region follows NEXT_PUBLIC_POSTHOG_HOST.
  async rewrites() {
    return [
      {
        source: `${POSTHOG_PROXY_PATH}/static/:path*`,
        destination: `${POSTHOG_ASSETS_HOST}/static/:path*`,
      },
      {
        source: `${POSTHOG_PROXY_PATH}/array/:path*`,
        destination: `${POSTHOG_ASSETS_HOST}/array/:path*`,
      },
      {
        source: `${POSTHOG_PROXY_PATH}/:path*`,
        destination: `${POSTHOG_HOST}/:path*`,
      },
    ];
  },
  // PostHog's API paths end in a slash (`/ingest/e/`), which Next would
  // otherwise redirect away. Page URLs keep their no-trailing-slash canonical
  // form because `src/proxy.ts` now issues that redirect itself.
  skipTrailingSlashRedirect: true,
  // HEIC photo decoding (src/lib/photoConvert.ts): libheif-js embeds a
  // multi-megabyte WebAssembly build, which is loaded from node_modules at
  // run time rather than run through the server bundler. sharp is external
  // by default.
  serverExternalPackages: ['heic-decode', 'libheif-js'],
  // Organizer photos are uploaded to Vercel Blob (src/app/api/organizer/photos).
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '*.public.blob.vercel-storage.com', pathname: '/markets/**' },
      // Vendor profile photos (src/app/api/vendor/photos/route.ts).
      { protocol: 'https', hostname: '*.public.blob.vercel-storage.com', pathname: '/vendors/**' },
    ],
  },
  // CI type-checks in its own step (`tsc --noEmit`), in a job that runs
  // beside the build. Checking again inside `next build` cost 11 seconds for
  // the same answer, so the CI build sets SKIP_BUILD_TYPECHECK=1. Vercel and
  // local builds leave it unset and keep the check.
  typescript: { ignoreBuildErrors: process.env.SKIP_BUILD_TYPECHECK === '1' },
  experimental: {
    // Unmatched URLs render `src/app/global-not-found.tsx`, a whole document
    // with the public frame. The root `not-found.tsx` stays small because
    // Next ships it inside every page's payload; see that file.
    globalNotFound: true,
    // Next defaults to cores-1 workers, which leaves one of the Vercel
    // builder's 4 cores idle through the ~100s static-generation phase while
    // the coordinator process sits at ~3% CPU (measured via --cpu-prof).
    // Locally the default is kept: dev machines have cores to spare.
    ...(process.env.VERCEL ? { cpus: Math.max(1, cpus().length) } : {}),
  },
};

/**
 * A larger young generation for the prerender workers on Vercel.
 *
 * Profiling the static-generation workers (November 2026) put 14% of their
 * CPU time in garbage collection: each page allocates a large React tree that
 * dies as soon as the page is written, and V8's default 16 MB semi-space
 * collects it many times per page. 64 MB cut the prerender phase by about 5%.
 * Next builds each worker's NODE_OPTIONS from this process's when it starts
 * them, which happens after this file is loaded, so setting it here reaches
 * the workers.
 */
if (process.env.VERCEL && !process.env.NODE_OPTIONS?.includes("--max-semi-space-size")) {
  process.env.NODE_OPTIONS = `${process.env.NODE_OPTIONS ?? ""} --max-semi-space-size=64`.trim();
}

const posthogPersonalApiKey = process.env.POSTHOG_API_KEY;
const posthogProjectId = process.env.POSTHOG_PROJECT_ID;

export default posthogPersonalApiKey && posthogProjectId
  ? withPostHogConfig(nextConfig, {
      personalApiKey: posthogPersonalApiKey,
      projectId: posthogProjectId,
      host: process.env.NEXT_PUBLIC_POSTHOG_HOST,
      sourcemaps: {
        enabled: true,
        deleteAfterUpload: true,
      },
    })
  : nextConfig;
