'use client';

import { useId, useState, useTransition } from 'react';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { setMarketEmailAction } from '@/app/(app)/vendor/messages/actions';

/** Email from one market, on or off. Saves as soon as it changes. */
export function MarketEmailSwitch({ marketId, marketName, emailOn }: { marketId: string; marketName: string; emailOn: boolean }) {
  const id = useId();
  const [on, setOn] = useState(emailOn);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, startSaving] = useTransition();

  function change(next: boolean) {
    const previous = on;
    setOn(next);
    setNote(null);
    startSaving(async () => {
      try {
        const result = await setMarketEmailAction(marketId, next);
        if (result.ok) setNote({ ok: true, text: result.message ?? 'Saved.' });
        else {
          setOn(previous);
          setNote({ ok: false, text: result.error });
        }
      } catch {
        setOn(previous);
        setNote({ ok: false, text: 'That did not save. Check your connection and try again.' });
      }
    });
  }

  return (
    <div className="flex flex-col gap-1 px-4 py-2">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <Label htmlFor={id} className="min-w-0 flex-1 py-2 text-sm leading-5 font-normal break-words text-zinc-900 dark:text-zinc-100">
          {marketName}
        </Label>
        <Switch id={id} checked={on} disabled={saving} onCheckedChange={change} className="data-[state=checked]:bg-green-700" />
      </div>
      {note ? (
        <p role={note.ok ? 'status' : 'alert'} className={note.ok ? 'pb-1 text-xs text-zinc-600 dark:text-zinc-400' : 'pb-1 text-xs font-medium text-red-700 dark:text-red-400'}>
          {note.text}
        </p>
      ) : null}
    </div>
  );
}
