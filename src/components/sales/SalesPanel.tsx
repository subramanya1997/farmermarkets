'use client';

import { useId, useMemo, useRef, useState, useTransition, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Lock, Pencil, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FormAlert } from '@/components/organizer/auth/FormBits';
import { formatMarketDay } from '@/lib/offeringDays';
import { SPLIT_HINTS, SPLIT_LABELS, formatMoney, moneyInput, parseMoney, type FieldError, type SalesSplit } from '@/lib/salesRules';
import { cn } from '@/lib/utils';
import { MoneyInput } from './MoneyInput';

type Result = { ok: true; message?: string } | { ok: false; error: string; fieldErrors?: FieldError[] };

export interface PanelReport {
  id: string;
  day: string;
  absent: boolean;
  totalCents: number;
  cashCents: number | null;
  cardCents: number | null;
  snapCents: number | null;
  tokenCents: number | null;
  incentiveCents: number | null;
  note: string | null;
  byMarket: boolean;
}

const SPLIT_FIELD: Record<SalesSplit, keyof PanelReport> = {
  cash: 'cashCents',
  card: 'cardCents',
  snap: 'snapCents',
  tokens: 'tokenCents',
  incentives: 'incentiveCents',
};

type Fields = { total: string; note: string } & Record<SalesSplit, string>;

function fieldsFor(report: PanelReport | undefined): Fields {
  const split = (key: SalesSplit) => (report && !report.absent ? moneyInput(report[SPLIT_FIELD[key]] as number | null) : '');
  return {
    total: report && !report.absent ? moneyInput(report.totalCents) : '',
    note: report?.note ?? '',
    cash: split('cash'),
    card: split('card'),
    snap: split('snap'),
    tokens: split('tokens'),
    incentives: split('incentives'),
  };
}

const CHIP =
  'min-h-11 shrink-0 rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700';
const CHIP_ON = 'border-green-700 bg-green-700 text-white dark:border-green-600 dark:bg-green-600';
const CHIP_OFF = 'border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800';

/**
 * The sales form and the list of past entries for one vendor at one market.
 * Picking a day that already has an entry loads it, so adding and fixing are
 * the same ten seconds. Used by the vendor, and by a market manager typing
 * in a paper slip.
 */
export function SalesPanel({
  marketName,
  splits,
  dayChoices,
  today,
  minDay,
  reports,
  initialDay,
  canEnter,
  closedNote,
  privacy,
  save,
  remove,
  children,
}: {
  marketName: string;
  splits: SalesSplit[];
  dayChoices: string[];
  today: string;
  minDay: string;
  reports: PanelReport[];
  initialDay?: string;
  /** False when the form is hidden and only the history shows. */
  canEnter: boolean;
  closedNote?: string;
  /** The privacy line under the form; the vendor's own form always has one. */
  privacy?: string;
  save: (input: unknown) => Promise<Result>;
  remove?: (reportId: string) => Promise<Result>;
  /** Shown between the form and the past entries: totals and a chart. */
  children?: ReactNode;
}) {
  const router = useRouter();
  const ids = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const byDay = useMemo(() => new Map(reports.map((report) => [report.day, report])), [reports]);
  const firstDay = initialDay ?? dayChoices.find((day) => !byDay.has(day)) ?? dayChoices[0] ?? today;
  const [day, setDay] = useState(firstDay);
  const [fields, setFields] = useState<Fields>(() => fieldsFor(byDay.get(firstDay)));
  const [otherDay, setOtherDay] = useState(!dayChoices.includes(firstDay));
  const [result, setResult] = useState<Result | null>(null);
  const [pending, startTransition] = useTransition();
  const [removing, setRemoving] = useState<string | null>(null);

  const existing = byDay.get(day);
  const errorFor = (path: string) => (result && !result.ok ? result.fieldErrors?.find((issue) => issue.path === path)?.message : undefined);

  function pick(next: string) {
    setDay(next);
    setFields(fieldsFor(byDay.get(next)));
    setResult(null);
  }

  function edit(report: PanelReport) {
    setOtherDay(!dayChoices.includes(report.day));
    pick(report.day);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  const splitSum = splits.reduce((sum, split) => {
    const cents = parseMoney(fields[split]);
    return sum + (typeof cents === 'number' ? cents : 0);
  }, 0);

  function send(absent: boolean) {
    setResult(null);
    startTransition(async () => {
      try {
        const outcome = await save({ day, absent, total: fields.total, note: fields.note, ...Object.fromEntries(splits.map((split) => [split, fields[split]])) });
        setResult(outcome);
        if (outcome.ok) router.refresh();
      } catch {
        setResult({ ok: false, error: 'That did not go through. Check your connection and try again.' });
      }
    });
  }

  function removeEntry(report: PanelReport) {
    if (!remove) return;
    if (!window.confirm(`Remove your entry for ${formatMarketDay(report.day)}?`)) return;
    setRemoving(report.id);
    setResult(null);
    startTransition(async () => {
      try {
        const outcome = await remove(report.id);
        setResult(outcome);
        if (outcome.ok) {
          if (report.day === day) setFields(fieldsFor(undefined));
          router.refresh();
        }
      } catch {
        setResult({ ok: false, error: 'That did not go through. Check your connection and try again.' });
      } finally {
        setRemoving(null);
      }
    });
  }

  return (
    <div className="flex flex-col gap-6">
      {canEnter ? (
        <form
          ref={formRef}
          onSubmit={(event) => {
            event.preventDefault();
            send(false);
          }}
          noValidate
          className="flex scroll-mt-16 flex-col gap-4 rounded-xl border border-zinc-200 bg-white p-4 shadow-xs sm:p-5 dark:border-zinc-800 dark:bg-zinc-900"
        >
          <fieldset className="flex min-w-0 flex-col gap-2">
            <legend className="mb-2 text-sm font-medium text-zinc-900 dark:text-zinc-100">Which market day?</legend>
            <div className="-mx-1 flex flex-wrap gap-2 px-1">
              {dayChoices.map((choice) => (
                <button
                  key={choice}
                  type="button"
                  aria-pressed={!otherDay && day === choice}
                  onClick={() => {
                    setOtherDay(false);
                    pick(choice);
                  }}
                  className={cn(CHIP, !otherDay && day === choice ? CHIP_ON : CHIP_OFF)}
                >
                  {choice === today ? 'Today' : formatMarketDay(choice)}
                </button>
              ))}
              <button type="button" aria-pressed={otherDay} onClick={() => setOtherDay(true)} className={cn(CHIP, otherDay ? CHIP_ON : CHIP_OFF)}>
                Other day
              </button>
            </div>
            {otherDay ? (
              <div className="mt-1 flex flex-col gap-1.5">
                <Label htmlFor={`${ids}-day`}>Market day</Label>
                <Input
                  id={`${ids}-day`}
                  type="date"
                  value={day}
                  min={minDay}
                  max={today}
                  onChange={(event) => pick(event.target.value)}
                  className="h-12 w-full text-base sm:w-56 md:text-base"
                  aria-invalid={errorFor('day') ? true : undefined}
                />
              </div>
            ) : null}
            {errorFor('day') ? <p className="text-sm text-red-700 dark:text-red-400">{errorFor('day')}</p> : null}
          </fieldset>

          {existing ? (
            <p className="rounded-lg bg-zinc-50 px-3 py-2 text-sm text-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-300">
              {existing.absent ? 'You said you were not there that day.' : `You reported ${formatMoney(existing.totalCents)} for this day.`} Saving replaces it.
            </p>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${ids}-total`} className="text-sm font-medium">
              Total sales
            </Label>
            <MoneyInput
              id={`${ids}-total`}
              large
              value={fields.total}
              placeholder={splitSum > 0 ? moneyInput(splitSum) : '0'}
              onChange={(event) => setFields((current) => ({ ...current, total: event.target.value }))}
              aria-invalid={errorFor('total') ? true : undefined}
              aria-describedby={`${ids}-total-hint`}
            />
            <p id={`${ids}-total-hint`} className={cn('text-sm', errorFor('total') ? 'text-red-700 dark:text-red-400' : 'text-zinc-500 dark:text-zinc-400')}>
              {errorFor('total') ?? 'Everything you sold that day, before any costs. A good guess is fine.'}
            </p>
          </div>

          {splits.length > 0 ? (
            <fieldset className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
              <legend className="px-1 text-sm font-medium text-zinc-900 dark:text-zinc-100">
                How it was paid <span className="font-normal text-zinc-500 dark:text-zinc-400">(optional)</span>
              </legend>
              <p className="text-sm text-zinc-500 dark:text-zinc-400">{marketName} asks for this split. Leave blank what you do not know.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {splits.map((split) => (
                  <div key={split} className="flex flex-col gap-1.5">
                    <Label htmlFor={`${ids}-${split}`}>{SPLIT_LABELS[split]}</Label>
                    <MoneyInput
                      id={`${ids}-${split}`}
                      value={fields[split]}
                      onChange={(event) => setFields((current) => ({ ...current, [split]: event.target.value }))}
                      aria-invalid={errorFor(split) ? true : undefined}
                      aria-describedby={`${ids}-${split}-hint`}
                    />
                    <p id={`${ids}-${split}-hint`} className={cn('text-xs', errorFor(split) ? 'text-red-700 dark:text-red-400' : 'text-zinc-500 dark:text-zinc-400')}>
                      {errorFor(split) ?? SPLIT_HINTS[split]}
                    </p>
                  </div>
                ))}
              </div>
            </fieldset>
          ) : null}

          {result ? <FormAlert tone={result.ok ? 'success' : 'error'}>{result.ok ? (result.message ?? 'Saved.') : result.error}</FormAlert> : null}

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="submit" disabled={pending} className="h-12 w-full bg-green-700 px-6 text-base text-white hover:bg-green-800 sm:w-auto dark:bg-green-700 dark:hover:bg-green-600">
              {pending && !removing ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : null}
              {existing ? 'Save changes' : 'Save sales'}
            </Button>
            <Button type="button" variant="outline" disabled={pending} onClick={() => send(true)} className="h-12 w-full px-5 text-base sm:w-auto">
              I was not there
            </Button>
          </div>

          {privacy ? (
            <p className="flex items-start gap-2 text-sm text-zinc-600 dark:text-zinc-400">
              <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-green-700 dark:text-green-400" />
              <span>{privacy}</span>
            </p>
          ) : null}
        </form>
      ) : closedNote ? (
        <FormAlert tone="info">{closedNote}</FormAlert>
      ) : null}

      {!canEnter && result ? <FormAlert tone={result.ok ? 'success' : 'error'}>{result.ok ? (result.message ?? 'Saved.') : result.error}</FormAlert> : null}

      {children}

      <section aria-labelledby={`${ids}-history`} className="flex flex-col gap-3">
        <h2 id={`${ids}-history`} className="text-base font-semibold tracking-tight">
          Past entries <span className="font-normal text-zinc-500 tabular-nums dark:text-zinc-400">{reports.length}</span>
        </h2>
        {reports.length === 0 ? (
          <p className="rounded-xl border border-dashed border-zinc-300 bg-white px-4 py-6 text-center text-sm text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400">
            Nothing yet. Your entries show up here, and you can fix any of them later.
          </p>
        ) : (
          <ul className="divide-y divide-zinc-200 overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xs dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
            {reports.map((report) => {
              const parts = splitsLine(report);
              return (
                <li key={report.id} className="flex items-center gap-2 px-3 py-2.5 sm:px-4">
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{dayWithYear(report.day, today)}</span>
                      <span className={cn('text-sm tabular-nums', report.absent ? 'text-zinc-500 dark:text-zinc-400' : 'font-semibold text-zinc-900 dark:text-zinc-50')}>
                        {report.absent ? 'Not there' : formatMoney(report.totalCents)}
                      </span>
                    </span>
                    {parts ? <span className="text-xs break-words text-zinc-500 dark:text-zinc-400">{parts}</span> : null}
                    {report.byMarket ? <span className="text-xs text-zinc-500 dark:text-zinc-400">Entered by the market</span> : null}
                  </div>
                  {canEnter ? (
                    <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0" onClick={() => edit(report)} aria-label={`Edit ${formatMarketDay(report.day)}`}>
                      <Pencil aria-hidden="true" />
                    </Button>
                  ) : null}
                  {remove ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-11 shrink-0 text-zinc-500 hover:text-red-700"
                      disabled={pending}
                      onClick={() => removeEntry(report)}
                      aria-label={`Remove ${formatMarketDay(report.day)}`}
                    >
                      {removing === report.id ? <Loader2 aria-hidden="true" className="animate-spin" /> : <Trash2 aria-hidden="true" />}
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function dayWithYear(day: string, today: string): string {
  return day.slice(0, 4) === today.slice(0, 4) ? formatMarketDay(day) : `${formatMarketDay(day)}, ${day.slice(0, 4)}`;
}

function splitsLine(report: PanelReport): string {
  if (report.absent) return '';
  const parts: string[] = [];
  for (const split of Object.keys(SPLIT_FIELD) as SalesSplit[]) {
    const cents = report[SPLIT_FIELD[split]] as number | null;
    if (cents) parts.push(`${SPLIT_LABELS[split]} ${formatMoney(cents)}`);
  }
  return parts.join(' · ');
}
