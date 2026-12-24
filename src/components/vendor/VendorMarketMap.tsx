'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { GeoJSONSource, Map as LibreMap } from 'maplibre-gl';
import { List, ChevronLeft, ChevronRight, Loader2, Maximize2, X } from 'lucide-react';
import { addMarketLayers, slugId, SOURCE, toFeatureCollection, wireClusterZoom, wireHover } from '@/components/mapLayers';
import { loadMapStyle, mapPerfOptions, MARKET_GREEN, prefersDarkMap } from '@/components/mapStyle';
import type { Center, DiscoveryHit } from '@/lib/vendorDiscovery';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { formatDay, place, resultAction } from './bits';
import { marketFrame, vendorMarketPins } from './vendorMarketPins';
import 'maplibre-gl/dist/maplibre-gl.css';

interface Props {
  markets: DiscoveryHit[];
  center?: Center;
  onSelect: (slug: string) => void;
  onUnavailable: () => void;
  selectedSlug?: string;
  application?: (slug: string) => { href: string; label: string } | undefined;
}

type Selection = { slugs: string[]; index: number };
const frameOptions = { padding: { top: 80, left: 48, right: 48, bottom: 48 }, maxZoom: 13 };
const statusLabels = {
  open: 'Accepting vendors', closed: 'Applications closed', paused: 'Applications paused',
  full: 'No dates available', soon: 'Opening soon', directory: 'Directory listing',
};

function status(hit: DiscoveryHit) {
  if (hit.status === 'open' && hit.deadline) return 'Apply by ' + formatDay(hit.deadline);
  if (hit.status === 'soon' && hit.opensOn) return 'Opens ' + formatDay(hit.opensOn);
  return statusLabels[hit.status];
}

export function VendorMarketMap(props: Props) {
  const pins = vendorMarketPins(props.markets);
  const bounds = marketFrame(pins, props.center);
  if (!bounds) return <p role="status">No public pins. Switch to the market list.</p>;
  return <MarketCanvas {...props} pins={pins} bounds={bounds} />;
}

function MarketCanvas({ markets, pins, bounds, onSelect, onUnavailable, selectedSlug, application }: Props & {
  pins: ReturnType<typeof vendorMarketPins>;
  bounds: [number, number, number, number];
}) {
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<LibreMap>();
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selection, setSelection] = useState<Selection>();
  const active = selection && markets.find(hit => hit.slug === selection.slugs[selection.index]);
  const selected = active?.slug ?? selectedSlug;
  const action = active && application?.(active.slug);
  const initialBounds = useRef(bounds);
  const previous = useRef('');
  const highlighted = useRef<string | undefined>(undefined);
  const reset = () => {
    setSelection(undefined);
    map?.fitBounds(bounds, frameOptions);
  };

  useEffect(() => {
    const element = container.current;
    if (!element || failed) return;
    let cancelled = false;
    let instance: LibreMap | undefined;
    let observer: ResizeObserver | undefined;
    const timeout = window.setTimeout(() => setFailed(true), 15000);
    async function start(node: HTMLDivElement) {
      const [{ default: libre }, style] = await Promise.all([import('maplibre-gl'), loadMapStyle(prefersDarkMap())]);
      if (cancelled) return;
      const view = new libre.Map({
        container: node, style, bounds: initialBounds.current, fitBoundsOptions: frameOptions,
        cooperativeGestures: true, attributionControl: false, dragRotate: false, pitchWithRotate: false,
        ...mapPerfOptions(),
      });
      instance = view;
      view.addControl(new libre.AttributionControl({ compact: true }));
      view.addControl(new libre.NavigationControl({ showCompass: false }), 'top-right');
      view.touchZoomRotate.disableRotation();
      observer = new ResizeObserver(() => view.resize());
      observer.observe(node);
      // A missing tile or font can leave an otherwise usable map. Check the completed first view.
      let baseTileLoaded = false;
      let loadError = false;
      view.on('sourcedata', event => {
        if (event.tile && event.sourceId !== SOURCE) baseTileLoaded = true;
      });
      view.on('error', () => { loadError = true; });
      view.once('load', () => {
        window.clearTimeout(timeout);
        if (cancelled) return;
        if (loadError && !baseTileLoaded) setFailed(true);
        else setLoading(false);
      });
      view.once('style.load', () => {
        if (cancelled) return;
        addMarketLayers(view, [], { cluster: true });
        wireHover(view);
        wireClusterZoom(view);
        view.setPaintProperty('market-dots', 'circle-radius', ['case', ['boolean', ['feature-state', 'active'], false], 11, 8]);
        view.on('click', ({ point: { x, y } }) => {
          const clusters = view.queryRenderedFeatures([x, y], { layers: ['market-clusters'] });
          const nearby = clusters.length ? [] : view.queryRenderedFeatures([[x - 10, y - 10], [x + 10, y + 10]], { layers: ['market-dots'] });
          // Several markets may share one venue. Make each available from the same pin.
          const slugs = [...new Set(nearby.map(feature => String(feature.properties.slug)))];
          setSelection(slugs.length ? { slugs, index: 0 } : undefined);
        });
        setMap(view);
      });
    }
    start(element).catch(() => { if (!cancelled) setFailed(true); });
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      observer?.disconnect();
      instance?.remove();
    };
  }, [failed]);

  useEffect(() => {
    if (!map || failed) return;
    // The picker recreates its arrays on every render. Keep the user's pan and zoom for identical results.
    const key = JSON.stringify([pins, bounds]);
    if (previous.current === key) return;
    const changed = previous.current !== '';
    previous.current = key;
    const points = pins.map(pin => ({ ...pin, id: slugId(pin.slug) }));
    map.getSource<GeoJSONSource>(SOURCE)?.setData(toFeatureCollection(points));
    map.setPaintProperty('market-dots', 'circle-color', [
      'case', ['in', ['get', 'slug'], ['literal', pins.filter(pin => pin.open).map(pin => pin.slug)]], MARKET_GREEN, '#475569',
    ]);
    if (changed) {
      setSelection(undefined);
      map.fitBounds(bounds, { ...frameOptions, duration: 0 });
    }
  }, [map, failed, pins, bounds]);

  useEffect(() => {
    if (!map || failed) return;
    if (highlighted.current) map.setFeatureState({ source: SOURCE, id: slugId(highlighted.current) }, { active: false });
    if (selected) map.setFeatureState({ source: SOURCE, id: slugId(selected) }, { active: true });
    highlighted.current = selected;
  }, [map, failed, selected]);

  const pin = pins.find(point => point.slug === active?.slug);
  const lat = pin?.lat, lon = pin?.lon;
  useEffect(() => {
    if (!map || failed || lat === undefined || lon === undefined) return;
    // Keep the selected market’s actions above the bottom navigation.
    container.current?.scrollIntoView({ block: 'nearest' });
    map.easeTo({ center: [lon, lat], offset: [0, -98], duration: 260 });
  }, [map, failed, lat, lon]);

  useEffect(() => {
    if (failed) onUnavailable();
  }, [failed, onUnavailable]);

  if (failed) return null;

  const hidden = markets.length - pins.length;
  return (
    <section aria-label="Market locations" className="space-y-2">
      <div className="relative isolate h-[clamp(22rem,55svh,30rem)] overflow-hidden rounded-xl border bg-muted"
        onKeyDown={event => { if (event.key === 'Escape') setSelection(undefined); }}>
        <div ref={container} className="relative z-0 h-full w-full" />
        {loading ? (
          <p role="status" className="absolute inset-0 flex items-center justify-center gap-2 bg-muted text-sm">
            <Loader2 aria-hidden className="size-4 animate-spin" />Loading market map…
          </p>
        ) : (
          <div className="absolute top-2 right-16 left-2 flex gap-2 text-sm font-medium">
            <Button type="button" variant="outline" aria-label="Fit results" title="Fit results" onClick={reset}
              className="bg-background shadow-sm market-mobile-icon dark:bg-background">
              <Maximize2 aria-hidden className="size-4" /><span className="hidden sm:inline">Fit results</span>
            </Button>
            <Select value={active?.slug ?? ''} onValueChange={slug => {
              if (slug) setSelection({ slugs: [slug], index: 0 });
            }}>
              <SelectTrigger aria-label="Locate a market on the map" className="min-w-0 max-w-64 bg-background shadow-sm dark:bg-background [&_[data-slot=select-value]]:truncate">
                <SelectValue placeholder="Locate a market">Change market</SelectValue>
              </SelectTrigger>
              <SelectContent position="popper" align="start" className="max-w-[calc(100vw-2rem)]">
                {pins.map(pin => <SelectItem key={pin.slug} value={pin.slug}>{pin.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        )}
        {active && selection && (
          <div role="region" aria-live="polite" aria-label="Selected market"
            className="absolute inset-x-2 bottom-8 mx-auto max-h-[55%] max-w-md overflow-auto rounded-xl border bg-background p-3 text-sm shadow-lg">
            <Button type="button" variant="ghost" size="icon" aria-label="Close market details" onClick={() => setSelection(undefined)}
              className="absolute top-0 right-0">
              <X className="size-4" aria-hidden />
            </Button>
            <h3 className="pr-8 font-semibold wrap-anywhere">{active.name}</h3>
            <p className="pr-8 text-muted-foreground">{[place(active), active.weekdays, active.miles != null && (active.miles < 0.1 ? '< 0.1 mi' : active.miles + ' mi')].filter(Boolean).join(' · ')}</p>
            <p className={active.status === 'open' ? 'font-medium text-green-800 dark:text-green-300' : ''}>
              {[status(active), active.seasonName].filter(Boolean).join(' · ')}
            </p>
            {active.fees && <p>{active.fees}</p>}
            {active.categoryNote && <p className="text-amber-800 dark:text-amber-300">{active.categoryNote}</p>}
            {active.match && <p className="text-muted-foreground">{active.match}</p>}
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              {selection.slugs.length > 1 && (
                <div className="flex basis-full items-center justify-center text-xs tabular-nums sm:basis-auto">
                  {[-1, 1].map(step => (
                    <Button key={step} type="button" variant="ghost" size="icon" aria-label={step < 0 ? 'Previous nearby market' : 'Next nearby market'}
                      className="first:order-first"
                      onClick={() => setSelection({ ...selection, index: (selection.index + step + selection.slugs.length) % selection.slugs.length })}>
                      {step < 0 ? <ChevronLeft aria-hidden className="size-4" /> : <ChevronRight aria-hidden className="size-4" />}
                    </Button>
                  ))}
                  <span className="order-first">{selection.index + 1} / {selection.slugs.length}</span>
                </div>
              )}
              {!action && <Button type="button" variant="ghost" onClick={() => onSelect(active.slug)}
                className="text-green-800 dark:text-green-300">
                <List aria-hidden /> Show in list
              </Button>}
              {action && <Link prefetch={false} href={action.href}
                className={resultAction(true) + ' ml-auto'}>
                {action.label}
              </Link>}
            </div>
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-[#15803d]" />Accepting vendors</span>
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-slate-600" />Other markets</span>
        {hidden > 0 && <span>{hidden} without public pins</span>}
      </div>
    </section>
  );
}
