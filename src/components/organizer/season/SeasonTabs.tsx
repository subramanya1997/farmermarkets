'use client';

import { Fragment, useState, type ReactNode } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { SEASON_TABS, type SeasonTab } from './bits';

const TRIGGER = 'min-h-10 flex-1 px-3 text-sm data-[state=active]:text-zinc-950 dark:data-[state=active]:text-zinc-50';

/**
 * Which season the forms below belong to. It changes when the organizer
 * switches season or after the changeover, and then the forms start over from
 * the server's data. It stays put when a market's first save turns the
 * in-memory default season (id null) into a real row, so the saved message stays.
 */
function useSeasonKey(seasonId: string | null, which: 'current' | 'next'): string {
  const [seen, setSeen] = useState({ seasonId, which, key: `${which}:${seasonId ?? 'new'}` });
  if (seen.seasonId !== seasonId || seen.which !== which) {
    const keep = seen.which === which && seen.seasonId === null;
    const next = { seasonId, which, key: keep ? seen.key : `${which}:${seasonId ?? 'new'}` };
    setSeen(next);
    return next.key;
  }
  return seen.key;
}

/**
 * The three season forms as tabs. The chosen tab is kept in `?tab=`
 * (replaceState, so no server round trip), and every tab stays mounted so
 * unsaved edits survive a look at another one.
 */
export function SeasonTabs({
  initialTab,
  seasonId,
  which,
  season,
  form,
  categories,
}: {
  initialTab: SeasonTab;
  seasonId: string | null;
  which: 'current' | 'next';
  season: ReactNode;
  form: ReactNode;
  categories: ReactNode;
}) {
  const [tab, setTab] = useState<SeasonTab>(initialTab);
  const key = useSeasonKey(seasonId, which);

  function choose(next: string) {
    const value = (SEASON_TABS as readonly string[]).includes(next) ? (next as SeasonTab) : 'season';
    setTab(value);
    const url = new URL(window.location.href);
    if (value === 'season') url.searchParams.delete('tab');
    else url.searchParams.set('tab', value);
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  }

  return (
    <Tabs value={tab} onValueChange={choose} className="gap-4">
      <TabsList className="h-12 w-full group-data-[orientation=horizontal]/tabs:h-12 sm:w-fit">
        <TabsTrigger value="season" className={TRIGGER}>
          Season
        </TabsTrigger>
        <TabsTrigger value="form" className={TRIGGER}>
          Form
        </TabsTrigger>
        <TabsTrigger value="categories" className={TRIGGER}>
          Categories
        </TabsTrigger>
      </TabsList>
      <TabsContent value="season" forceMount className="min-w-0 data-[state=inactive]:hidden">
        <Fragment key={key}>{season}</Fragment>
      </TabsContent>
      <TabsContent value="form" forceMount className="min-w-0 data-[state=inactive]:hidden">
        <Fragment key={key}>{form}</Fragment>
      </TabsContent>
      <TabsContent value="categories" forceMount className="min-w-0 data-[state=inactive]:hidden">
        <Fragment key={key}>{categories}</Fragment>
      </TabsContent>
    </Tabs>
  );
}
