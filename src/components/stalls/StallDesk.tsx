'use client';

import { useState, useSyncExternalStore } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { dayIn, localDay, weekdayOf } from '@/lib/offeringDays';
import { stallCount, type AssignmentRecord, type AttendanceRecord } from '@/lib/stallRules';
import type { StallDesk as StallDeskData } from '@/lib/stalls';
import { AssignBoard } from './AssignBoard';
import { CheckInList } from './CheckInList';
import { LayoutBuilder } from './LayoutBuilder';
import { STALL_TABS, type StallTab } from './tabs';

const TRIGGER = 'min-h-10 flex-1 px-3 text-sm data-[state=active]:text-zinc-950 dark:data-[state=active]:text-zinc-50';

const noop = () => () => {};

/**
 * One market's stalls in three short tabs. With no layout yet it opens on
 * Layout; on a market day it opens on Check in; otherwise on Assign. The
 * chosen tab is kept in `?tab=` so a refresh lands on the same one.
 */
export function StallDesk({ slug, desk, initialTab }: { slug: string; desk: StallDeskData; initialTab: StallTab | null }) {
  // A travelling organizer still checks vendors in on the market’s local date.
  const today = useSyncExternalStore(noop, () => desk.timezone ? dayIn(desk.timezone) : localDay(), () => desk.today);
  const hasStalls = stallCount(desk.layout) > 0;
  const marketDay = desk.weekdays.length > 0 && desk.weekdays.includes(weekdayOf(today) as (typeof desk.weekdays)[number]);
  const [tab, setTab] = useState<StallTab>(() => {
    if (!desk.canEdit || initialTab === 'checkin' || (!initialTab && desk.vendors.some(v => v.approvedDates?.includes(today)))) return 'checkin';
    if (!hasStalls) return 'layout';
    return initialTab ?? (marketDay && desk.assignments.length > 0 ? 'checkin' : 'assign');
  });
  const [records, setRecords] = useState<AssignmentRecord[]>(desk.assignments);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>(desk.attendance);

  function choose(next: string) {
    const value = !desk.canEdit ? 'checkin' : (STALL_TABS as readonly string[]).includes(next) ? (next as StallTab) : 'assign';
    setTab(value);
    const url = new URL(window.location.href);
    url.searchParams.set('tab', value);
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  }

  // Stalls removed in Layout take their assignments with them, here as on the server.
  const stallIds = new Set(desk.layout.rows.flatMap((row) => row.stalls.map((stall) => stall.id)));
  const liveRecords = records.filter((record) => stallIds.has(record.stallId));

  return (
    <Tabs value={tab} onValueChange={choose} className="gap-4">
      {/* A helper only checks vendors in, so there is nothing to switch between. */}
      {desk.canEdit ? (
        <TabsList className="h-12 w-full group-data-[orientation=horizontal]/tabs:h-12 sm:w-fit">
          <TabsTrigger value="checkin" className={TRIGGER}>
            Check in
          </TabsTrigger>
          <TabsTrigger value="assign" className={TRIGGER}>
            Assign
          </TabsTrigger>
          <TabsTrigger value="layout" className={TRIGGER}>
            Layout
          </TabsTrigger>
        </TabsList>
      ) : null}
      <TabsContent value="checkin" className="min-w-0">
        <CheckInList
          key={today}
          slug={slug}
          layout={desk.layout}
          vendors={desk.vendors}
          records={liveRecords}
          attendance={attendance}
          weekdays={desk.weekdays}
          today={today}
          onAttendance={setAttendance}
        />
      </TabsContent>
      {desk.canEdit ? (
        <>
          <TabsContent value="assign" className="min-w-0">
            <AssignBoard key={today} slug={slug} layout={desk.layout} vendors={desk.vendors} records={liveRecords} weekdays={desk.weekdays} today={today} onRecords={setRecords} />
          </TabsContent>
          {/* Kept mounted so unsaved layout edits survive a look at another tab. */}
          <TabsContent value="layout" forceMount className="min-w-0 data-[state=inactive]:hidden">
            <LayoutBuilder
              slug={slug}
              layout={desk.layout}
              pin={desk.pin}
              assignedStallIds={[...new Set(liveRecords.filter((record) => record.vendorId).map((record) => record.stallId))]}
            />
          </TabsContent>
        </>
      ) : null}
    </Tabs>
  );
}
