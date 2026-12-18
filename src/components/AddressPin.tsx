'use client';

import dynamic from 'next/dynamic';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { ArrowUpRight, MapPin } from 'lucide-react';
import { locateAddress } from '@/app/(app)/addressActions';
import { pinSchema, startingPin, type Pin } from '@/lib/addressPin';

const PinPickerMap = dynamic(() => import('./organizer/editor/PinPickerMap'), {
  ssr: false,
  loading: () => <div className="h-full animate-pulse bg-zinc-100 dark:bg-zinc-900" />,
});

export function AddressPin({ address, pin, center, hidden, onChange }: {
  address: string;
  pin?: Pin;
  center?: Pin;
  hidden?: boolean;
  onChange: (pin: Pin) => void;
}) {
  const shown = pinSchema.safeParse(pin).success ? pin : undefined;
  const [placedFor, setPlacedFor] = useState(shown ? address : '');
  const [pending, setPending] = useState('');
  const [retry, setRetry] = useState<{ address: string }>();
  const [failure, setFailure] = useState<{ address: string; message: string }>();
  const canFind = address.length >= 5 && !hidden;
  const settled = !!shown && address === placedFor;
  const request = useRef(0);
  const applyPin = useEffectEvent((next: Pin) => onChange(next));

  // Keep a saved or hand-adjusted pin until the address changes or the user
  // explicitly asks to locate it again. Never apply a stale lookup to the form.
  useEffect(() => {
    if (!canFind || (settled && retry?.address !== address)) return;
    const id = ++request.current;
    let stale = false;
    const timer = setTimeout(async () => {
      setPending(address);
      const matches = await locateAddress(address).catch(() => null);
      if (stale || request.current !== id) return;
      setPending('');
      const next = startingPin(address, matches ?? []);
      if (next) {
        setFailure(undefined);
        setPlacedFor(address);
        setRetry(undefined);
        applyPin(next);
      } else {
        const message = !matches ? 'Address lookup is unavailable.' : matches.length ? 'Several locations matched.' : 'No street address matched.';
        setFailure({ address, message });
      }
    }, retry?.address === address ? 0 : 800);
    return () => {
      stale = true;
      clearTimeout(timer);
      setPending('');
    };
  }, [address, canFind, retry, settled]);

  function movePin(next: Pin) {
    request.current++;
    setPending('');
    setRetry(undefined);
    setFailure(undefined);
    setPlacedFor(address);
    onChange(next);
  }

  return (
    <div className="flex min-w-0 flex-col gap-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <span className="font-medium">Map pin</span>
        {canFind && (
          <button type="button" className="inline-flex min-h-11 items-center gap-1 font-medium text-green-800 hover:underline dark:text-green-300"
            disabled={pending === address} onClick={() => { setFailure(undefined); setRetry({ address }); }}>
            <MapPin aria-hidden className="size-4" />{pending === address ? 'Finding address…' : 'Find on map'}
          </button>
        )}
      </div>
      <p role="status" className="text-xs text-zinc-600 dark:text-zinc-400">
        {hidden ? 'The map is hidden from shoppers.' : failure?.address === address && pending !== address
          ? `${failure.message} Tap the map to place the pin.`
          : shown ? 'Drag the pin or tap the map to adjust the location.' : 'Enter the address or tap the map to place a pin.'}
      </p>
      <div className="h-64 overflow-hidden rounded-lg border sm:h-80">
        <PinPickerMap pin={shown} center={center} onChange={movePin} />
      </div>
      {shown && (
        <a href={`https://www.google.com/maps/search/?api=1&query=${shown.lat},${shown.lon}`} target="_blank" rel="noopener noreferrer"
          className="inline-flex min-h-10 w-fit items-center gap-1 font-medium text-green-800 hover:underline dark:text-green-300">
          Open in Google Maps <ArrowUpRight aria-hidden className="size-3.5" />
        </a>
      )}
    </div>
  );
}
