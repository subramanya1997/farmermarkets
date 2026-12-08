'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';

export interface BarPoint {
  key: string;
  /** Short label for the readout and the screen reader table, like "Sat, Dec 5". */
  label: string;
  value: number;
  /** The value as people read it, like "$1,240". */
  display: string;
}

/**
 * One series of bars over time, the same look as the vendor Footprint chart:
 * a recessive baseline, the top value labeled, tap or hover a bar to read
 * it. The numbers are also in a table for screen readers, and the table is
 * what prints.
 */
export function BarChart({ title, points, summary, unit }: { title: string; points: BarPoint[]; summary: string; unit: string }) {
  const [active, setActive] = useState<number | null>(null);
  if (points.length === 0) return null;
  const max = Math.max(1, ...points.map((point) => point.value));
  const top = points.reduce((best, point) => (point.value > best.value ? point : best), points[0]);
  const shown = active === null ? null : points[active];
  return (
    <figure className="flex flex-col gap-3">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{title}</span>
        <span aria-live="polite" className="min-h-5 text-sm text-zinc-600 tabular-nums dark:text-zinc-400">
          {shown ? `${shown.label}: ${shown.display}` : summary}
        </span>
      </figcaption>
      <div aria-hidden="true" className="relative h-36 print:hidden" onMouseLeave={() => setActive(null)}>
        <span className="absolute top-0 left-0 text-[11px] leading-none text-zinc-500 tabular-nums dark:text-zinc-400">{top.display}</span>
        <div className="absolute inset-x-0 top-4 h-px bg-zinc-100 dark:bg-zinc-800" />
        <div className="absolute inset-x-0 bottom-0 h-px bg-zinc-300 dark:bg-zinc-700" />
        <div className="absolute inset-x-0 top-4 bottom-0 flex items-end justify-start gap-[3px]">
          {points.map((point, index) => (
            <button
              type="button"
              tabIndex={-1}
              key={point.key}
              className="flex h-full max-w-10 min-w-0 flex-1 cursor-default items-end"
              onMouseEnter={() => setActive(index)}
              onFocus={() => setActive(index)}
              onClick={() => setActive(index)}
            >
              <span
                className={cn(
                  'block w-full rounded-t-[4px] transition-colors',
                  point.value > 0 ? (active === index ? 'bg-green-800 dark:bg-green-300' : 'bg-green-600 dark:bg-green-500') : 'bg-zinc-200 dark:bg-zinc-700',
                )}
                style={{ height: point.value > 0 ? `${Math.max(4, (point.value / max) * 100)}%` : 2 }}
              />
            </button>
          ))}
        </div>
      </div>
      <div aria-hidden="true" className="flex justify-between text-[11px] text-zinc-500 print:hidden dark:text-zinc-400">
        <span>{points[0].label}</span>
        {points.length > 1 ? <span>{points[points.length - 1].label}</span> : null}
      </div>
      <table className="sr-only">
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col">When</th>
            <th scope="col">{unit}</th>
          </tr>
        </thead>
        <tbody>
          {points.map((point) => (
            <tr key={point.key}>
              <th scope="row">{point.label}</th>
              <td>{point.display}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

export interface BarRow {
  key: string;
  label: string;
  value: number;
  display: string;
  detail?: string;
}

/**
 * Ranked horizontal bars with the value written on every row, so nothing
 * depends on hover. Reads well at 375px and prints as is.
 */
export function BarList({ rows, limit }: { rows: BarRow[]; limit?: number }) {
  const [all, setAll] = useState(false);
  const max = Math.max(1, ...rows.map((row) => row.value));
  const shown = limit && !all ? rows.slice(0, limit) : rows;
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col gap-2.5">
        {shown.map((row) => (
          <li key={row.key} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 break-words text-zinc-900 dark:text-zinc-100">
                {row.label}
                {row.detail ? <span className="text-zinc-500 dark:text-zinc-400"> · {row.detail}</span> : null}
              </span>
              <span className="shrink-0 font-medium text-zinc-900 tabular-nums dark:text-zinc-50">{row.display}</span>
            </div>
            <div aria-hidden="true" className="h-2 rounded-full bg-zinc-100 dark:bg-zinc-800">
              <div className="h-2 rounded-full bg-green-600 dark:bg-green-500 print:bg-zinc-600" style={{ width: `${row.value > 0 ? Math.max(2, (row.value / max) * 100) : 0}%` }} />
            </div>
          </li>
        ))}
      </ul>
      {limit && rows.length > limit ? (
        <button
          type="button"
          onClick={() => setAll((value) => !value)}
          className="min-h-11 self-start rounded-md text-sm font-medium text-green-700 underline underline-offset-2 hover:text-green-800 print:hidden dark:text-green-400"
        >
          {all ? 'Show fewer' : `Show all ${rows.length}`}
        </button>
      ) : null}
    </div>
  );
}
