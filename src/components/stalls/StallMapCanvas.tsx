'use client';

import { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import { loadMapStyle, mapPerfOptions, prefersDarkMap } from '@/components/mapStyle';
import type { StallRow } from '@/lib/stallRules';
import { STALL_FILL, addStallLayers, setStallData, stallBounds, stallFeatures, type StallTone } from './stallMapLayers';

import 'maplibre-gl/dist/maplibre-gl.css';

/**
 * The stalls of a market on the site's one map style, for shoppers: taken
 * stalls in market green, the picked one in amber. Tapping a stall picks it.
 * Two fingers move the map, so it never traps the page scroll on a phone.
 */
export default function StallMapCanvas({
  rows,
  tones,
  focus,
  onSelect,
}: {
  rows: StallRow[];
  /** Stall id to how it is painted; anything missing is an empty stall. */
  tones: Record<string, StallTone>;
  /** A stall to bring into view. */
  focus: string | null;
  onSelect: (stallId: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const readyRef = useRef(false);
  const latest = useRef({ rows, tones, onSelect });

  useEffect(() => {
    latest.current = { rows, tones, onSelect };
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    let map: maplibregl.Map | undefined;
    const bounds = stallBounds(latest.current.rows);

    loadMapStyle(prefersDarkMap()).then((style) => {
      if (cancelled || !bounds) return;
      map = new maplibregl.Map({
        container,
        style,
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
        cooperativeGestures: true,
        ...mapPerfOptions(),
        bounds,
        fitBoundsOptions: { padding: 40, maxZoom: 20 },
        maxZoom: 21,
      });
      mapRef.current = map;
      map.addControl(new maplibregl.AttributionControl({ compact: true }));
      const credit = container.querySelector('.maplibregl-ctrl-attrib');
      credit?.classList.remove('maplibregl-compact-show');
      credit?.removeAttribute('open');
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
      map.touchZoomRotate.disableRotation();
      map.on('load', () => {
        if (!map || cancelled) return;
        const { rows: currentRows, tones: currentTones } = latest.current;
        addStallLayers(map, stallFeatures(currentRows, (id) => currentTones[id] ?? 'empty'), prefersDarkMap());
        readyRef.current = true;
        map.on('click', STALL_FILL, (event) => {
          const stallId = event.features?.[0]?.properties?.stallId;
          if (typeof stallId === 'string') latest.current.onSelect(stallId);
        });
        map.on('mouseenter', STALL_FILL, () => {
          if (map) map.getCanvas().style.cursor = 'pointer';
        });
        map.on('mouseleave', STALL_FILL, () => {
          if (map) map.getCanvas().style.cursor = '';
        });
      });
    });

    return () => {
      cancelled = true;
      readyRef.current = false;
      map?.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    setStallData(map, stallFeatures(rows, (id) => tones[id] ?? 'empty'));
  }, [rows, tones]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focus) return;
    const bounds = stallBounds(rows.filter((row) => row.stalls.some((stall) => stall.id === focus)));
    if (bounds) map.fitBounds(bounds, { padding: 60, maxZoom: 20.5, duration: 400 });
  }, [focus, rows]);

  return <div ref={containerRef} className="h-full w-full" role="application" aria-label="Stall map" />;
}
