'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { CalendarX2, Check, Loader2, MapPin, Share2, Tent } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { setVendorAttendanceAction } from '@/app/(app)/vendor/market-days/actions';
import type { VendorMarketDay, VendorMarketDays as MarketDays } from '@/lib/stalls';
import { cn } from '@/lib/utils';
import { CARD, GREEN_BUTTON, dayLabel, featureWords, longDay } from './bits';

type Said = VendorMarketDay['said'];

/**
 * One market's coming days for a vendor: "coming" or "not coming" in one tap
 * (the answer follows the days they applied for until they say otherwise),
 * the stall they stand in that day, and a button to share where to find them.
 */
export function VendorMarketDays({ entry, vendorName }: { entry: MarketDays; vendorName: string }) {
  const where = [entry.market.city, entry.market.state].filter(Boolean).join(', ');
  return (
    <section aria-label={entry.market.name} className={cn(CARD, 'overflow-hidden')}>
      <header className="p-4 sm:p-5">
        <h2 className="text-base font-semibold break-words">{entry.market.name}</h2>
        {where ? (
          <p className="mt-0.5 flex items-center gap-1 text-sm text-zinc-500 dark:text-zinc-400">
            <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
            {where}
          </p>
        ) : null}
      </header>
      {entry.days.length === 0 ? (
        <p className="border-t border-zinc-200 px-4 py-4 text-sm text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">No market days in the next few weeks.</p>
      ) : (
        <ul className="divide-y divide-zinc-200 border-t border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {entry.days.map((day) => (
            <DayRow key={day.day} day={day} entry={entry} vendorName={vendorName} />
          ))}
        </ul>
      )}
    </section>
  );
}

function DayRow({ day, entry, vendorName }: { day: VendorMarketDay; entry: MarketDays; vendorName: string }) {
  const [said, setSaid] = useState<Said>(day.said);
  const [note, setNote] = useState(day.note ?? '');
  const [savedNote, setSavedNote] = useState(day.note ?? '');
  const [error, setError] = useState<string | null>(null);
  const [shared, setShared] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const coming = said ? said === 'coming' : day.usual;

  function save(next: Said, nextNote: string) {
    const previous = said;
    setSaid(next);
    setError(null);
    startTransition(async () => {
      const result = await setVendorAttendanceAction({ marketId: entry.market.id, day: day.day, said: next, note: nextNote });
      if (result.ok) setSavedNote(next === 'not_coming' ? nextNote.trim() : '');
      else {
        setSaid(previous);
        setError(result.error);
      }
    });
  }

  const mapPath = day.stall ? `/markets/${entry.market.slug}?stall=${day.stall.id}#stall-map` : `/markets/${entry.market.slug}`;

  async function share() {
    if (!day.stall) return;
    const text = `Find ${vendorName || 'us'} at stall ${day.stall.label}, ${entry.market.name}, on ${longDay(day.day)}.`;
    const mapUrl = `${window.location.origin}${mapPath}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `${vendorName} at ${entry.market.name}`, text, url: mapUrl });
        return;
      }
      await navigator.clipboard.writeText(`${text} ${mapUrl}`);
      setShared('Copied. Paste it anywhere.');
    } catch {
      // Closing the share sheet is not an error.
    }
  }

  const stallLine = day.stall ? [`Row ${day.stall.rowName}`, day.stall.size, featureWords(day.stall.features), day.stall.note].filter(Boolean).join(' · ') : null;

  return (
    <li className="flex flex-col gap-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className="text-sm font-semibold">{dayLabel(day.day)}</p>
        <p className="flex items-center gap-1 text-xs text-zinc-500 dark:text-zinc-400">
          {pending ? <Loader2 aria-hidden="true" className="size-3.5 animate-spin" /> : null}
          {said ? (said === 'coming' ? 'You confirmed' : 'You called off') : day.usual ? 'Expected, as on your application' : 'Not one of your usual days'}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2" role="group" aria-label={`Are you coming on ${dayLabel(day.day)}?`}>
        <Button
          type="button"
          aria-pressed={coming}
          onClick={() => save('coming', '')}
          className={cn('h-12 text-base sm:h-10 sm:text-sm', coming ? GREEN_BUTTON : 'border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300')}
        >
          <Check aria-hidden="true" />
          Coming
        </Button>
        <Button
          type="button"
          aria-pressed={!coming}
          onClick={() => save('not_coming', note)}
          className={cn(
            'h-12 text-base sm:h-10 sm:text-sm',
            !coming ? 'bg-zinc-800 text-white hover:bg-zinc-700 dark:bg-zinc-200 dark:text-zinc-900' : 'border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300',
          )}
        >
          <CalendarX2 aria-hidden="true" />
          Not coming
        </Button>
      </div>

      {said === 'not_coming' ? (
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            save('not_coming', note);
          }}
        >
          <label htmlFor={`note-${entry.market.id}-${day.day}`} className="sr-only">
            A note for the organizer
          </label>
          <Input
            id={`note-${entry.market.id}-${day.day}`}
            value={note}
            maxLength={200}
            placeholder="A note for the organizer (optional)"
            onChange={(event) => setNote(event.target.value)}
            className="h-11 text-base sm:h-9 sm:text-sm"
          />
          {note.trim() !== savedNote ? (
            <Button type="submit" variant="outline" className="h-11 sm:h-9" disabled={pending}>
              Save
            </Button>
          ) : null}
        </form>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">
          {error}
        </p>
      ) : null}

      {coming ? (
        day.stall ? (
          <div className="flex flex-wrap items-center gap-3 rounded-lg bg-green-50 px-3 py-2.5 dark:bg-green-950/30">
            <Tent aria-hidden="true" className="size-5 shrink-0 text-green-700 dark:text-green-400" />
            <div className="min-w-0 flex-1 basis-40">
              <p className="text-sm font-semibold text-green-950 dark:text-green-100">Your stall: {day.stall.label}</p>
              {stallLine ? <p className="text-xs break-words text-green-900/80 dark:text-green-200/80">{stallLine}</p> : null}
            </div>
            <div className="flex w-full gap-2 sm:w-auto">
              <Button asChild variant="outline" className="h-11 flex-1 bg-white sm:h-9 sm:flex-none dark:bg-zinc-900">
                <Link href={mapPath} target="_blank">
                  See the map
                </Link>
              </Button>
              <Button type="button" variant="outline" className="h-11 flex-1 bg-white sm:h-9 sm:flex-none dark:bg-zinc-900" onClick={share}>
                <Share2 aria-hidden="true" />
                Share
              </Button>
            </div>
            {shared ? (
              <p role="status" className="w-full text-xs text-green-900 dark:text-green-200">
                {shared}
              </p>
            ) : null}
          </div>
        ) : (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {entry.hasLayout ? 'The market has not given you a stall for this day yet.' : 'This market has not set up its stall map yet. Your stall shows here once it does.'}
          </p>
        )
      ) : null}
    </li>
  );
}
