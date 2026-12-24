'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, Check, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/organizer/auth/FormBits';
import { decideApplicationAction } from '@/app/(app)/dashboard/markets/[slug]/vendors/actions';
import { moveOnWaitlistAction } from '@/app/(app)/dashboard/markets/[slug]/season/actions';

export interface WaitlistEntry {
  id: string;
  place: number;
  name: string;
  /** What they sell and which category, already worded. */
  detail: string;
  /** Their category has reached its limit. */
  categoryFull: boolean;
  /** Eligibility for this market, independent of whether the vendor has a public profile. */
  canApprove: boolean;
}

const ICON_BUTTON = 'text-zinc-600 dark:text-zinc-300';

/**
 * The wait-list in line order. Each vendor can be moved up or down, or given
 * the spot with one tap: that approves them and emails them right away.
 */
export function WaitlistList({ slug, entries, readOnly = false }: { slug: string; entries: WaitlistEntry[]; readOnly?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function run(key: string, action: () => Promise<{ ok: true; message?: string } | { ok: false; error: string }>, done?: string) {
    setError(null);
    setNotice(null);
    setBusy(key);
    startTransition(async () => {
      const result = await action();
      setBusy(null);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      if (done) setNotice(done);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <ol className="divide-y divide-zinc-200 overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xs dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
        {entries.map((entry, index) => (
          <li key={entry.id} className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:px-4">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <span
                aria-hidden="true"
                className="flex size-8 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-sm font-semibold text-zinc-700 tabular-nums dark:bg-zinc-800 dark:text-zinc-200"
              >
                {entry.place}
              </span>
              <div className="min-w-0">
                <Link
                  href={`/dashboard/markets/${slug}/vendors/${entry.id}`}
                  className="text-sm font-semibold break-words text-zinc-900 hover:underline dark:text-zinc-50"
                >
                  <span className="sr-only">Number {entry.place} on the wait-list: </span>
                  {entry.name}
                </Link>
                {entry.detail ? <p className="text-sm break-words text-zinc-600 dark:text-zinc-400">{entry.detail}</p> : null}
                {entry.categoryFull ? <p className="text-xs text-amber-900 dark:text-amber-200">Their category is still full.</p> : null}
              </div>
            </div>
            {readOnly ? null : (
              <div className="flex flex-wrap items-center gap-1 sm:shrink-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className={ICON_BUTTON}
                  disabled={isPending || index === 0}
                  aria-label={`Move ${entry.name} up`}
                  onClick={() => run(`${entry.id}:up`, () => moveOnWaitlistAction(slug, entry.id, 'up'))}
                >
                  {busy === `${entry.id}:up` ? <Loader2 aria-hidden="true" className="animate-spin" /> : <ArrowUp aria-hidden="true" />}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className={ICON_BUTTON}
                  disabled={isPending || index === entries.length - 1}
                  aria-label={`Move ${entry.name} down`}
                  onClick={() => run(`${entry.id}:down`, () => moveOnWaitlistAction(slug, entry.id, 'down'))}
                >
                  {busy === `${entry.id}:down` ? <Loader2 aria-hidden="true" className="animate-spin" /> : <ArrowDown aria-hidden="true" />}
                </Button>
                <Button
                  type="button"
                  disabled={isPending || !entry.canApprove}
                  title={entry.canApprove ? undefined : 'This account is unavailable for approval'}
                  className="ml-1 flex-1 basis-32 bg-green-700 text-white hover:bg-green-800 sm:flex-none dark:bg-green-700 dark:hover:bg-green-600"
                  onClick={() =>
                    run(`${entry.id}:approve`, () => decideApplicationAction(slug, entry.id, true), `${entry.name} is approved for your roster. We emailed them.`)
                  }
                >
                  {busy === `${entry.id}:approve` ? <Loader2 aria-hidden="true" className="animate-spin" /> : <Check aria-hidden="true" />}
                  Give the spot
                </Button>
              </div>
            )}
          </li>
        ))}
      </ol>
      <div aria-live="polite">
        {notice ? <FormAlert tone="success">{notice}</FormAlert> : null}
        {error ? <FormAlert>{error}</FormAlert> : null}
      </div>
    </div>
  );
}
