'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarPlus, Check, Loader2, Mail } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { FormAlert, PRIMARY_BUTTON } from '@/components/organizer/auth/FormBits';
import {
  inviteReturningVendorsAction,
  makeSeasonCurrentAction,
  startNextSeasonAction,
} from '@/app/(app)/dashboard/markets/[slug]/season/actions';
import { cn } from '@/lib/utils';
import { plural } from './bits';
import { useUnsavedTabs } from './SeasonTabs';

export interface UpcomingSummary {
  id: string;
  name: string;
  /** Its application window in one sentence. */
  windowText: string;
  returningInvited: boolean;
  privateDraft: boolean;
  configured: boolean;
  accepting: boolean;
}

export interface ChangeoverNumbers {
  joining: number;
  leaving: number;
  carried: number;
}

type Busy = 'start' | 'invite' | 'changeover' | null;

const SECONDARY_BUTTON = 'w-full sm:w-auto';

/**
 * Next season at a glance: start it, invite this season's vendors back, and
 * the changeover that makes it the current season.
 */
export function NextSeasonCard({
  slug,
  currentName,
  upcoming,
  returningCount,
  preview,
}: {
  slug: string;
  currentName: string;
  upcoming: UpcomingSummary | null;
  /** This season's approved vendors who have not applied to next season yet. */
  returningCount: number;
  preview: ChangeoverNumbers | null;
}) {
  const router = useRouter();
  const unsaved = useUnsavedTabs();
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const base = `/dashboard/markets/${slug}/season`;

  function run(which: Exclude<Busy, null>, action: () => Promise<void>) {
    setError(null);
    setNotice(null);
    setBusy(which);
    startTransition(async () => {
      await action();
      setBusy(null);
    });
  }

  function startNext() {
    run('start', async () => {
      const result = await startNextSeasonAction(slug);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setNotice(result.message ?? 'Next season is set up.');
      router.push(`${base}?season=next`);
    });
  }

  function invite() {
    run('invite', async () => {
      const result = await inviteReturningVendorsAction(slug);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setNotice(result.message ?? 'Vendors invited.');
      router.refresh();
    });
  }

  function makeCurrent(seasonId: string) {
    run('changeover', async () => {
      const result = await makeSeasonCurrentAction(slug, seasonId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setConfirmOpen(false);
      setNotice(result.message ?? 'Next season is now the current season.');
      router.push(base);
      router.refresh();
    });
  }

  const spinner = (which: Busy) => (isPending && busy === which ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : null);

  return (
    <details className="min-w-0 rounded-xl border px-4 py-2 sm:px-5">
      <summary className="min-h-11 cursor-pointer py-2 font-semibold tracking-tight">
        Next season
        {upcoming && (
          <span className="ml-2 text-sm font-normal break-words text-muted-foreground">
            {upcoming.name} · {upcoming.windowText}
          </span>
        )}
      </summary>

      <div className="mt-3 flex flex-col gap-4">
        {unsaved.length > 0 && <p className="text-sm text-muted-foreground">Save changes in {unsaved.join(', ')} before switching seasons.</p>}
        {upcoming === null ? (
          <>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Start a private draft with this season&apos;s questions and categories.
            </p>
            <Button type="button" onClick={startNext} disabled={isPending || unsaved.length > 0} className={cn(PRIMARY_BUTTON, 'sm:w-auto')}>
              {spinner('start') ?? <CalendarPlus aria-hidden="true" />}
              Draft next season
            </Button>
          </>
        ) : (
          <>
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              {upcoming.returningInvited ? (
                <p className="flex min-h-11 items-center gap-2 text-sm text-zinc-600 sm:min-h-10 dark:text-zinc-400">
                  <Check aria-hidden="true" className="size-4 text-green-700 dark:text-green-400" />
                  Vendors invited
                </p>
              ) : (
                <Button type="button" variant="outline" onClick={invite} disabled={isPending || !upcoming.accepting || returningCount === 0} className={SECONDARY_BUTTON}>
                  {spinner('invite') ?? <Mail aria-hidden="true" />}
                  {returningCount > 0 ? `Invite this season's vendors back (${returningCount})` : "Invite this season's vendors back"}
                </Button>
              )}

              <Dialog
                open={confirmOpen}
                onOpenChange={(open) => {
                  if (isPending) return;
                  setConfirmOpen(open);
                  if (!open) setError(null);
                }}
              >
                <DialogTrigger asChild>
                  <Button type="button" variant="outline" disabled={isPending || upcoming.privateDraft || unsaved.length > 0} className={SECONDARY_BUTTON}>
                    Make it the current season
                  </Button>
                </DialogTrigger>
                <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
                  <DialogHeader>
                    <DialogTitle className="break-words">Make {upcoming.name} the current season?</DialogTitle>
                    <DialogDescription className="break-words">
                      {currentName} ends, and your market page shows the vendors approved for {upcoming.name}.
                    </DialogDescription>
                  </DialogHeader>
                  <ChangeoverSentences preview={preview} upcomingName={upcoming.name} configured={upcoming.configured} />
                  {error && confirmOpen ? <FormAlert>{error}</FormAlert> : null}
                  <DialogFooter className="gap-2">
                    <DialogClose asChild>
                      <Button type="button" variant="outline" disabled={isPending} className={SECONDARY_BUTTON}>
                        Cancel
                      </Button>
                    </DialogClose>
                    <Button
                      type="button"
                      onClick={() => makeCurrent(upcoming.id)}
                      disabled={isPending}
                      className={cn(PRIMARY_BUTTON, 'sm:w-auto')}
                    >
                      {spinner('changeover')}
                      Make it current
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </div>
          </>
        )}

        <div aria-live="polite" className="flex flex-col gap-2 empty:hidden">
          {error && !confirmOpen ? <FormAlert>{error}</FormAlert> : null}
          {notice ? <FormAlert tone="success">{notice}</FormAlert> : null}
        </div>
      </div>
    </details>
  );
}

function ChangeoverSentences({ preview, upcomingName, configured }: { preview: ChangeoverNumbers | null; upcomingName: string; configured: boolean }) {
  if (!preview) return null;
  const lines: string[] = [];
  lines.push(
    preview.joining > 0
      ? `${plural(preview.joining, 'vendor', 'vendors')} approved for ${upcomingName} will show on your market page.`
      : `No vendors are approved for ${upcomingName} yet, so your market page will show none until you approve some.`,
  );
  if (preview.leaving > 0) {
    lines.push(
      `${plural(preview.leaving, "of today's vendors comes", "of today's vendors come")} off your market page, because they are not approved for ${upcomingName} yet.`,
    );
  }
  if (preview.carried > 0) {
    lines.push(
      configured
        ? `${plural(preview.carried, 'pending or wait-listed application closes', 'pending or wait-listed applications close')}. Vendors need a fresh application for ${upcomingName}.`
        : `${plural(preview.carried, 'waiting application moves', 'waiting applications move')} over to ${upcomingName}, so nobody loses their place.`,
    );
  }
  return (
    <ul className="flex list-disc flex-col gap-2 pl-5 text-sm break-words text-zinc-700 dark:text-zinc-300">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}
