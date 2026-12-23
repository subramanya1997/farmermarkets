import { EXPLORER_DATASET_PAGE_SIZE, explorerRefresh, getExplorerRecords, marketService, slimMarket, withListLayers } from './data';
import { after, NextRequest, NextResponse } from 'next/server';
import { getPostHogServer } from '@/lib/posthogServer';

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 50;
/**
 * Raised from 500 so the map/filter explorer can pull the dataset in ~9
 * parallel requests instead of 18 sequential ones. Pair it with `fields=slim`
 * (below) — a 1,000-record page of full records is still a multi-MB response.
 */
const MAX_LIMIT = 1000;

type ParsedCoordinates =
  | { userLat?: number; userLon?: number; error?: undefined }
  | { error: string; userLat?: undefined; userLon?: undefined };

function parsePositiveIntegerParam(
  value: string | null,
  fallback: number,
  max = Number.MAX_SAFE_INTEGER
) {
  if (value === null) {
    return fallback;
  }

  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return Math.min(Math.max(Math.floor(parsed), 1), max);
}

function parseCoordinates(latParam: string | null, lonParam: string | null): ParsedCoordinates {
  if (latParam === null && lonParam === null) {
    return {};
  }

  if (latParam === null || lonParam === null) {
    return { error: 'Both lat and lon are required when sorting by distance' };
  }

  const userLat = Number(latParam);
  const userLon = Number(lonParam);

  if (
    !Number.isFinite(userLat) ||
    !Number.isFinite(userLon) ||
    Math.abs(userLat) > 90 ||
    Math.abs(userLon) > 180
  ) {
    return { error: 'lat must be between -90 and 90 and lon must be between -180 and 180' };
  }

  return { userLat, userLon };
}

function recordRequestMetrics(startedAt: number, statusCode: '200' | '400' | '500') {
  const posthog = getPostHogServer();
  if (!posthog) return;

  const attributes = { method: 'GET', route: '/api/markets', status_code: statusCode };
  posthog.metrics.count('http.requests', 1, { attributes });
  posthog.metrics.histogram('http.request.duration', Date.now() - startedAt, {
    unit: 'ms',
    attributes,
  });
  after(() => posthog.metrics.flush().catch((error) => {
    console.error('PostHog metrics flush failed', error);
  }));
}

// GET /api/markets - Get all markets (with pagination)
export async function GET(request: NextRequest) {
  const startedAt = Date.now();
  const searchParams = request.nextUrl.searchParams;
  const page = parsePositiveIntegerParam(searchParams.get('page'), DEFAULT_PAGE);
  const limit = parsePositiveIntegerParam(searchParams.get('limit'), DEFAULT_LIMIT, MAX_LIMIT);
  const search = searchParams.get('search') || '';
  const country = searchParams.get('country') || '';
  const state = searchParams.get('state') || '';
  // `fields=slim` returns only what the client map/filter UI reads. Anything
  // else (including no value) keeps the full record, so existing consumers of
  // this endpoint are unaffected.
  const slim = searchParams.get('fields') === 'slim';

  // Get user location for distance sorting
  const coordinates = parseCoordinates(searchParams.get('lat'), searchParams.get('lon'));
  if (coordinates.error) {
    recordRequestMetrics(startedAt, '400');
    return NextResponse.json(
      { error: coordinates.error },
      { status: 400 }
    );
  }

  try {
    // The explorer's dataset download: no query, slim fields, full pages.
    // Served from one serialized copy (see `getExplorerRecords`) and safe to
    // cache, since every reader gets the same answer.
    const isDatasetPage =
      slim &&
      limit === EXPLORER_DATASET_PAGE_SIZE &&
      !search &&
      !country &&
      !state &&
      coordinates.userLat === undefined;
    if (isDatasetPage) {
      const { pages, complete } = await getExplorerRecords();
      const refresh = explorerRefresh();
      if (refresh) after(() => refresh);
      const body = pages[page - 1];
      if (body) {
        recordRequestMetrics(startedAt, '200');
        return new NextResponse(body, {
          headers: {
            'Content-Type': 'application/json',
            // Short at the edge: the explorer stitches ten of these together,
            // and they should all be cut from the same list (it checks, see
            // `pagination.version` and src/hooks/useAllMarkets.ts).
            'Cache-Control': complete ? 'public, max-age=300, s-maxage=300, stale-while-revalidate=300' : 'no-store',
          },
        });
      }
    }

    // Get markets with all the filters applied through the service
    const result = await marketService.getMarkets({
      page,
      limit,
      search,
      country,
      state,
      userLat: coordinates.userLat,
      userLon: coordinates.userLon,
    });

    // Cards say what the market page says: organizer edits and the cover photo.
    const data = await withListLayers(result.data);

    // Return response with pagination metadata
    recordRequestMetrics(startedAt, '200');
    return NextResponse.json({ ...result, data: slim ? data.map(slimMarket) : data });
  } catch (error) {
    console.error('Error fetching markets:', error);
    recordRequestMetrics(startedAt, '500');
    return NextResponse.json(
      { error: 'Failed to fetch markets' },
      { status: 500 }
    );
  }
}
