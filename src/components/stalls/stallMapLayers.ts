import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import { MARKET_GREEN, MARKET_GREEN_DARK } from '@/components/mapStyle';
import { rowShapes, type StallRow } from '@/lib/stallRules';

/**
 * Stalls drawn on the site's one map style: each stall a small rectangle on
 * the ground with its label, in the same greens as the market dots. Shared
 * by the organizer's row placer and the public stall map so a stall looks
 * the same in both.
 */

export const STALL_SOURCE = 'stalls';
export const STALL_FILL = 'stalls-fill';

/** How a stall is painted. */
export type StallTone = 'taken' | 'empty' | 'away' | 'selected' | 'dim';

export function stallFeatures(rows: readonly StallRow[], tone: (stallId: string) => StallTone = () => 'empty') {
  return {
    type: 'FeatureCollection' as const,
    features: rows.flatMap((row) => {
      const labels = new Map(row.stalls.map((stall) => [stall.id, stall.label]));
      return rowShapes(row).map((shape) => ({
        type: 'Feature' as const,
        geometry: { type: 'Polygon' as const, coordinates: [shape.ring] },
        properties: { stallId: shape.stallId, label: labels.get(shape.stallId) ?? '', tone: tone(shape.stallId) },
      }));
    }),
  };
}

/** Every corner of every placed stall, for fitting the map to the layout. */
export function stallBounds(rows: readonly StallRow[]): [[number, number], [number, number]] | null {
  const points = rows.flatMap((row) => rowShapes(row).flatMap((shape) => shape.ring));
  if (points.length === 0) return null;
  const lons = points.map((point) => point[0]);
  const lats = points.map((point) => point[1]);
  return [
    [Math.min(...lons), Math.min(...lats)],
    [Math.max(...lons), Math.max(...lats)],
  ];
}

export function addStallLayers(map: MapLibreMap, data: ReturnType<typeof stallFeatures>, dark: boolean) {
  const paper = dark ? '#18181b' : '#ffffff';
  map.addSource(STALL_SOURCE, { type: 'geojson', data });
  map.addLayer({
    id: STALL_FILL,
    type: 'fill',
    source: STALL_SOURCE,
    paint: {
      'fill-color': ['match', ['get', 'tone'], 'taken', MARKET_GREEN, 'selected', '#f59e0b', 'away', dark ? '#3f3f46' : '#e4e4e7', paper],
      'fill-opacity': ['match', ['get', 'tone'], 'dim', 0.35, 0.95],
    },
  });
  map.addLayer({
    id: 'stalls-line',
    type: 'line',
    source: STALL_SOURCE,
    paint: {
      'line-color': ['match', ['get', 'tone'], 'selected', '#b45309', 'dim', dark ? '#52525b' : '#a1a1aa', MARKET_GREEN_DARK],
      'line-width': ['match', ['get', 'tone'], 'selected', 2.5, 1],
    },
  });
  map.addLayer({
    id: 'stalls-label',
    type: 'symbol',
    source: STALL_SOURCE,
    minzoom: 17.5,
    layout: {
      'text-field': ['get', 'label'],
      'text-font': ['Noto Sans Bold'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 17.5, 8, 20, 13],
      'text-allow-overlap': true,
      'text-ignore-placement': true,
    },
    paint: {
      'text-color': ['match', ['get', 'tone'], 'taken', '#ffffff', 'selected', '#451a03', dark ? '#e4e4e7' : MARKET_GREEN_DARK],
    },
  });
}

export function setStallData(map: MapLibreMap, data: ReturnType<typeof stallFeatures>) {
  (map.getSource(STALL_SOURCE) as GeoJSONSource | undefined)?.setData(data);
}
