'use client';

import { useState, type ReactNode } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

type Tab = 'board' | 'rules';

const TRIGGER = 'min-h-10 flex-1 px-4 text-sm data-[state=active]:text-zinc-950 dark:data-[state=active]:text-zinc-50';

/** Board and Rules. The tab is kept in `?tab=` so a refresh after an action stays put. */
export function PaperworkTabs({ initialTab, attention, rulesCount, board, rules }: { initialTab: Tab; attention: number; rulesCount: number; board: ReactNode; rules: ReactNode }) {
  const [tab, setTab] = useState<Tab>(initialTab);

  function choose(next: string) {
    const value: Tab = next === 'rules' ? 'rules' : 'board';
    setTab(value);
    const url = new URL(window.location.href);
    if (value === 'board') url.searchParams.delete('tab');
    else url.searchParams.set('tab', value);
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  }

  return (
    <Tabs value={tab} onValueChange={choose} className="gap-4">
      <TabsList className="h-12 w-full group-data-[orientation=horizontal]/tabs:h-12 sm:w-fit">
        <TabsTrigger value="board" className={TRIGGER}>
          Board
          {attention > 0 ? (
            <span className="rounded-full bg-amber-600 px-1.5 py-px text-xs font-semibold text-white tabular-nums">
              {attention}
              <span className="sr-only"> need attention</span>
            </span>
          ) : null}
        </TabsTrigger>
        <TabsTrigger value="rules" className={TRIGGER}>
          Rules
          <span className="text-xs font-normal text-zinc-500 tabular-nums dark:text-zinc-400">{rulesCount}</span>
        </TabsTrigger>
      </TabsList>
      <TabsContent value="board" className="min-w-0">
        {board}
      </TabsContent>
      <TabsContent value="rules" className="min-w-0">
        {rules}
      </TabsContent>
    </Tabs>
  );
}
