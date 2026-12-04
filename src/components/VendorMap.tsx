'use client';

import { useEffect, useMemo, useRef } from 'react';
import maplibregl, { type GeoJSONSource } from 'maplibre-gl';
import { escapeHtml } from './leafletPopupHtml';
import { trackEvent } from '@/lib/analytics';
import { loadMapStyle, mapPerfOptions, prefersDarkMap } from './mapStyle';
import { SOURCE, addMarketLayers, featureProps, slugId, toFeatureCollection, wireClusterZoom, wireHover, type MarketPoint } from './mapLayers';
import type { VendorPoint } from '@/lib/directoryVendors';
import 'maplibre-gl/dist/maplibre-gl.css';

export interface VendorMapView {
  /** west, south, east, north */
  bbox: [number, number, number, number];
  center: { lat: number; lon: number };
}

interface VendorMapProps {
  points: VendorPoint[];
  center?: [number, number];
  zoom?: number;
  height?: string;
  /** Called after every move, so a caller can list what the map shows. */
  onViewChange?: (view: VendorMapView) => void;
}

const DEFAULT_CENTER: [number, number] = [39.8283, -98.5795];

/**
 * The vendor explorer map, in the same style as the market map: every vendor
 * dot in one clustered source, green clusters with counts when zoomed out and
 * single dots up close. The dots arrive in parts and are swapped into the
 * source as they load, without rebuilding the map.
 */
export default function VendorMap({ points, center = DEFAULT_CENTER, zoom = 4, height = '500px', onViewChange }: VendorMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const readyRef = useRef(false);
  const userMovedRef = useRef(false);
  const onViewRef = useRef(onViewChange);
  useEffect(() => {
    onViewRef.current = onViewChange;
  }, [onViewChange]);
  const initialViewRef = useRef({ center, zoom });

  const mapPoints = useMemo<MarketPoint[]>(
    () => points.map(([slug, name, lat, lon]) => ({ id: slugId(slug), slug, name, lat, lon })),
    [points],
  );
  const pointsRef = useRef(mapPoints);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    let map: maplibregl.Map | undefined;

    const report = () => {
      if (!map) return;
      const b = map.getBounds();
      const c = map.getCenter();
      onViewRef.current?.({ bbox: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], center: { lat: c.lat, lon: c.lng } });
    };

    loadMapStyle(prefersDarkMap()).then((style) => {
      if (cancelled) return;
      const { center: start, zoom: startZoom } = initialViewRef.current;
      map = new maplibregl.Map({
        container,
        style,
        center: [start[1], start[0]],
        zoom: startZoom,
        attributionControl: false,
        cooperativeGestures: true,
        dragRotate: false,
        pitchWithRotate: false,
        ...mapPerfOptions(),
      });
      mapRef.current = map;
      map.addControl(new maplibregl.AttributionControl({ compact: true }));
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
      map.touchZoomRotate.disableRotation();

      map.once('style.load', () => {
        if (!map) return;
        addMarketLayers(map, pointsRef.current, { cluster: true });
        readyRef.current = true;
        wireClusterZoom(map);
        wireHover(map);
        map.on('click', 'market-dots', (event) => {
          const feature = event.features?.[0];
          if (!feature || !map) return;
          const { slug, name } = featureProps(feature);
          const href = `/vendors/${encodeURIComponent(slug)}`;
          new maplibregl.Popup({ closeButton: false, offset: 12, className: 'market-popup', maxWidth: '260px' })
            .setLngLat((feature.geometry as { coordinates: [number, number] }).coordinates)
            .setHTML(
              `<a class="market-popup-card" href="${escapeHtml(href)}"><span class="market-popup-name">${escapeHtml(name)}</span><span class="market-popup-cta">View vendor</span></a>`,
            )
            .addTo(map);
          trackEvent('Vendor Map Marker Selected', { vendor_slug: slug });
        });
        report();
      });
      map.on('moveend', report);
      map.on('dragstart', () => (userMovedRef.current = true));
      map.on('zoomstart', (event) => {
        if ((event as { originalEvent?: Event }).originalEvent) userMovedRef.current = true;
      });
    });

    return () => {
      cancelled = true;
      readyRef.current = false;
      map?.remove();
      mapRef.current = null;
    };
  }, []);

  // New dots (another part loaded, or a search narrowed them): swap the data in place.
  useEffect(() => {
    pointsRef.current = mapPoints;
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    (map.getSource(SOURCE) as GeoJSONSource | undefined)?.setData(toFeatureCollection(mapPoints));
  }, [mapPoints]);

  useEffect(() => {
    initialViewRef.current = { center, zoom };
    const map = mapRef.current;
    if (!map || userMovedRef.current) return;
    map.jumpTo({ center: [center[1], center[0]], zoom });
  }, [center, zoom]);

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label="Map of farmers market vendors"
      style={{ height, width: '100%' }}
      className="isolate z-0 overflow-hidden rounded-2xl border border-zinc-200 bg-[#f6f6f2] dark:border-zinc-800 dark:bg-zinc-900"
    />
  );
}
