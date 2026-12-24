'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { PRIMARY_BUTTON } from '@/components/organizer/auth/FormBits';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { SEASON_TABS, type SeasonTab } from './bits';

const TAB_LABELS = { season: 'Season', form: 'Questions', categories: 'Categories', application: 'Application' };
const UnsavedContext = createContext<{ names: string[]; setDirty: (key: SeasonTab, dirty: boolean) => void }>({
  names: [],
  setDirty: () => {},
});

/** Keep publishing blocked until the settings shown in preview match the other tabs. */
export function useTabChanges(key: SeasonTab, dirty: boolean) {
  const { setDirty } = useContext(UnsavedContext);
  useEffect(() => {
    setDirty(key, dirty);
  }, [setDirty, key, dirty]);
}

export function useUnsavedTabs() {
  return useContext(UnsavedContext).names;
}

const TRIGGER = 'market-control min-w-0 flex-1 px-2 text-sm whitespace-normal sm:px-3 data-[state=active]:text-zinc-950 dark:data-[state=active]:text-zinc-50';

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
 * The season forms as tabs. The chosen tab is kept in `?tab=`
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
  application,
  summary,
  hasDates,
  children,
}: {
  initialTab: SeasonTab;
  seasonId: string | null;
  which: 'current' | 'next';
  season: ReactNode;
  form: ReactNode;
  categories: ReactNode;
  application: ReactNode;
  summary: string;
  hasDates: boolean;
  children: ReactNode;
}) {
  const [tab, setTab] = useState<SeasonTab>(initialTab);
  const applicationTab = useRef<HTMLButtonElement>(null);
  const key = useSeasonKey(seasonId, which);

  const [dirty, setFlags] = useState<Partial<Record<SeasonTab, boolean>>>({});
  const setDirty = useCallback((key: SeasonTab, value: boolean) => {
    setFlags((state) => (Boolean(state[key]) === value ? state : { ...state, [key]: value }));
  }, []);
  const names = SEASON_TABS.filter((id) => dirty[id]).map((id) => TAB_LABELS[id]);
  const panels = { season, form, categories, application };

  function choose(next: string) {
    const value = (SEASON_TABS as readonly string[]).includes(next) ? (next as SeasonTab) : 'season';
    setTab(value);
    const url = new URL(window.location.href);
    if (value === 'season') url.searchParams.delete('tab');
    else url.searchParams.set('tab', value);
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  }

  return (
    <UnsavedContext.Provider value={{ names, setDirty }}>
      <Tabs value={tab} onValueChange={choose} className="min-w-0 gap-4">
        <p role="status" className="text-sm font-medium text-muted-foreground">{summary}</p>
        <TabsList className="grid w-full grid-cols-2 group-data-[orientation=horizontal]/tabs:h-auto sm:grid-cols-4">
          {SEASON_TABS.map((id) => (
            <TabsTrigger key={id} value={id} className={TRIGGER} ref={id === 'application' ? applicationTab : undefined}>
              {TAB_LABELS[id]}
              {dirty[id] && (
                <span className="size-1.5 rounded-full bg-amber-600">
                  <span className="sr-only">Unsaved</span>
                </span>
              )}
            </TabsTrigger>
          ))}
        </TabsList>
        {SEASON_TABS.map((id) => (
          <TabsContent key={id + key} value={id} forceMount className="min-w-0 data-[state=inactive]:hidden">
            {panels[id]}
            {id === 'season' && hasDates && !dirty.season && (
              <Button type="button" className={PRIMARY_BUTTON} onClick={() => {
                choose('application');
                applicationTab.current?.focus();
              }}>
                Manage application
              </Button>
            )}
          </TabsContent>
        ))}
      </Tabs>
      {children}
    </UnsavedContext.Provider>
  );
}
