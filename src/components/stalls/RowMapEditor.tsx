'use client';

import { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import { loadMapStyle, mapPerfOptions, prefersDarkMap } from '@/components/mapStyle';
import { bearingBetween, offsetPoint, rowEnd, rowLengthMeters, type StallRow } from '@/lib/stallRules';
import { addStallLayers, setStallData, stallBounds, stallFeatures } from './stallMapLayers';

import 'maplibre-gl/dist/maplibre-gl.css';

const round = (value: number) => Math.round(value * 1e7) / 1e7;

function handle(kind: 'start' | 'end', text: string): HTMLElement {
  const element = document.createElement('div');
  element.className =
    kind === 'start'
      ? 'flex h-9 min-w-9 cursor-grab items-center justify-center rounded-full border-2 border-white bg-green-700 px-1.5 text-xs font-bold text-white shadow-md'
      : 'flex size-7 cursor-grab items-center justify-center rounded-full border-2 border-green-700 bg-white text-sm font-bold text-green-800 shadow-md';
  element.textContent = text;
  element.setAttribute('aria-label', kind === 'start' ? `Move row ${text}` : 'Turn this row');
  return element;
}

/**
 * Place stall rows on the real map. Every placed row has two handles: the
 * green one with the row's name moves the whole row, the white one at the far
 * end turns it. The map uses the site's one style, so what the organizer
 * lines up here is what shoppers see on the market page.
 */
export default function RowMapEditor({
  rows,
  pin,
  onChange,
}: {
  rows: StallRow[];
  pin: { lat: number; lon: number };
  onChange: (rows: StallRow[]) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const rowsRef = useRef(rows);
  const onChangeRef = useRef(onChange);
  const readyRef = useRef(false);

  useEffect(() => {
    onChangeRef.current = onChange;
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    let map: maplibregl.Map | undefined;

    loadMapStyle(prefersDarkMap()).then((style) => {
      if (cancelled) return;
      map = new maplibregl.Map({
        container,
        style,
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
        // The page scrolls with one finger; the map needs two, so dragging a handle never scrolls the page away.
        cooperativeGestures: true,
        ...mapPerfOptions(),
        center: [pin.lon, pin.lat],
        zoom: 18.5,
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
        addStallLayers(map, stallFeatures(rowsRef.current, () => 'taken'), prefersDarkMap());
        const bounds = stallBounds(rowsRef.current);
        if (bounds) map.fitBounds(bounds, { padding: 56, maxZoom: 20, duration: 0 });
        readyRef.current = true;
        syncMarkers();
      });
    });

    return () => {
      cancelled = true;
      readyRef.current = false;
      for (const marker of markersRef.current) marker.remove();
      markersRef.current = [];
      map?.remove();
      mapRef.current = null;
    };
    // The map is created once; rows arrive through the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Rebuild the handles from the rows. Called when rows change from outside, not while dragging. */
  function syncMarkers() {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    for (const marker of markersRef.current) marker.remove();
    markersRef.current = [];
    setStallData(map, stallFeatures(rowsRef.current, () => 'taken'));

    for (const row of rowsRef.current) {
      const placed = row.map;
      const end = rowEnd(row);
      if (!placed || !end) continue;
      const start = new maplibregl.Marker({ element: handle('start', row.name.slice(0, 3)), draggable: true }).setLngLat([placed.lon, placed.lat]).addTo(map);
      const turn = new maplibregl.Marker({ element: handle('end', '↻'), draggable: true }).setLngLat([end.lon, end.lat]).addTo(map);

      const update = (next: { lat: number; lon: number; bearing: number }, commit: boolean) => {
        rowsRef.current = rowsRef.current.map((item) =>
          item.id === row.id ? { ...item, map: { lat: round(next.lat), lon: round(next.lon), bearing: Math.round(next.bearing * 10) / 10 } } : item,
        );
        setStallData(map, stallFeatures(rowsRef.current, () => 'taken'));
        if (commit) onChangeRef.current(rowsRef.current);
      };
      const current = () => rowsRef.current.find((item) => item.id === row.id)?.map ?? placed;

      const moved = (commit: boolean) => {
        const at = start.getLngLat();
        const bearing = current().bearing;
        const far = offsetPoint({ lat: at.lat, lon: at.lng }, rowLengthMeters(row), bearing);
        turn.setLngLat([far.lon, far.lat]);
        update({ lat: at.lat, lon: at.lng, bearing }, commit);
      };
      start.on('drag', () => moved(false));
      start.on('dragend', () => moved(true));

      const turned = (commit: boolean) => {
        const from = current();
        const to = turn.getLngLat();
        const bearing = bearingBetween(from, { lat: to.lat, lon: to.lng });
        update({ lat: from.lat, lon: from.lon, bearing }, commit);
        if (commit) {
          // The row has a fixed length: snap the handle back onto its end.
          const far = offsetPoint(from, rowLengthMeters(row), bearing);
          turn.setLngLat([far.lon, far.lat]);
        }
      };
      turn.on('drag', () => turned(false));
      turn.on('dragend', () => turned(true));

      markersRef.current.push(start, turn);
    }
  }

  useEffect(() => {
    // Our own drags already updated the ref; anything else (a row added, a size changed) redraws.
    if (rowsRef.current === rows) return;
    rowsRef.current = rows;
    syncMarkers();
  });

  return <div ref={containerRef} className="h-full w-full" role="application" aria-label="Map for placing stall rows" />;
}
