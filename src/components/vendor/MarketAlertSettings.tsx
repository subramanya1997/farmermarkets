'use client';

import { useState, useTransition } from 'react';
import { Bell, BellRing, LocateFixed } from 'lucide-react';
import { approximate, type DiscoveryOrigin } from '@/lib/vendorDiscovery';
import type { MarketAlertArea } from '@/lib/vendorMarketAlerts';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { MarketRadius } from './MarketRadius';
import { PRIMARY_COLOR } from './bits';

export function MarketAlertSettings({ initial, origin, saveAction }: {
  initial: MarketAlertArea | null;
  origin?: DiscoveryOrigin;
  saveAction: (area: MarketAlertArea | null) => Promise<{ ok: true; area: MarketAlertArea | null } | { ok: false; error: string }>;
}) {
  const [saved, setSaved] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [point, setPoint] = useState<DiscoveryOrigin | undefined>(initial ?? origin);
  const [radius, setRadius] = useState(initial?.radius ?? 25);
  const [error, setError] = useState('');
  const [locating, setLocating] = useState(false);
  const [pending, start] = useTransition();
  const busy = locating || pending;
  const Icon = saved ? BellRing : Bell;

  function locate() {
    const failed = () => {
      setLocating(false);
      setError('Location unavailable. Allow location access or use your business location.');
    };
    setError('');
    if (!navigator.geolocation) return failed();
    setLocating(true);
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      setPoint({ ...approximate({ lat: coords.latitude, lon: coords.longitude }), label: 'your saved location' });
      setLocating(false);
    }, failed, { maximumAge: 300000, timeout: 10000 });
  }

  function update(input: MarketAlertArea | null) {
    setError('');
    start(async () => {
      try {
        const result = await saveAction(input);
        if (!result.ok) return setError(result.error);
        setSaved(result.area);
        setPoint(result.area ?? origin);
        setEditing(false);
      } catch {
        setError('Connection lost. Please try again.');
      }
    });
  }

  return (
    <Dialog open={editing} onOpenChange={open => {
      if (busy) return;
      if (open) {
        setError('');
        setPoint(saved ?? origin);
        setRadius(saved?.radius ?? 25);
      }
      setEditing(open);
    }}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className={saved ? 'text-green-800 dark:text-green-300' : undefined}>
          <Icon aria-hidden />
          Nearby market alerts
          <span className="sr-only">{saved ? 'On' : 'Off'}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-y-auto text-sm">
        <DialogHeader className="pr-5 text-left">
          <DialogTitle>Nearby openings</DialogTitle>
          <DialogDescription>
            We check daily and notify you here. Only your approximate area is saved.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-center gap-2">
          <MarketRadius radius={radius} onChange={setRadius} disabled={busy} />
          {point && <span className="min-w-0 flex-1 wrap-anywhere">from {point.label}</span>}
        </div>
        <details open={!point || undefined}>
          <summary className="cursor-pointer py-2 font-medium text-green-800 dark:text-green-300">Change location</summary>
          <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" className="max-w-full max-sm:w-full" disabled={busy} onClick={locate}>
            <LocateFixed aria-hidden className="size-4" />{locating ? 'Locating…' : 'Use my location'}
          </Button>
          {origin && (point?.lat !== origin.lat || point?.lon !== origin.lon) && (
            <Button type="button" variant="outline" className="max-w-full max-sm:w-full" disabled={busy} onClick={() => { setPoint(origin); setError(''); }}>
              <span className="truncate">Use {origin.label}</span>
            </Button>
          )}
          </div>
        </details>
        {error && <p role="alert" className="text-red-700 dark:text-red-400">{error}</p>}
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <Button type="button" className={PRIMARY_COLOR} disabled={busy || !point}
            onClick={() => point && update({ ...point, radius })}>
            {pending ? 'Saving…' : saved ? 'Save changes' : 'Turn on alerts'}
          </Button>
          {saved && <Button type="button" variant="ghost" disabled={busy} onClick={() => update(null)}>Turn off alerts</Button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
