/**
 * Small pure helpers for the season screen, shared by the server page and
 * the client components (so no 'use client' here).
 */
import type { WindowState } from '@/lib/seasonRules';

export const SEASON_TABS = ['season', 'form', 'categories'] as const;
export type SeasonTab = (typeof SEASON_TABS)[number];

export function readSeasonTab(value: string | string[] | undefined): SeasonTab {
  const tab = Array.isArray(value) ? value[0] : value;
  return (SEASON_TABS as readonly string[]).includes(tab ?? '') ? (tab as SeasonTab) : 'season';
}

/** "May 1, 2027" from "2027-05-01", the same on the server and in every time zone. */
export function formatDay(isoDay: string): string {
  const [year, month, day] = isoDay.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** A season's application window in one plain sentence. */
export function windowSentence(window: WindowState, opensOn: string | null, closesOn: string | null): string {
  if (window === 'not_yet') return opensOn ? `Applications open on ${formatDay(opensOn)}.` : 'Applications are not open yet.';
  if (window === 'closed') return closesOn ? `Applications closed on ${formatDay(closesOn)}.` : 'Applications are closed.';
  return closesOn ? `Vendors can apply now, until ${formatDay(closesOn)}.` : 'Vendors can apply now.';
}

export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}
