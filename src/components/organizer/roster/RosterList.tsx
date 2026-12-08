'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCheck, LoaderCircle, Send, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { approveReturningVendorsAction, cancelRosterInviteAction, resendRosterInviteAction } from '@/app/(app)/dashboard/markets/[slug]/roster/actions';

export type RosterStateView = 'invited' | 'unsent' | 'checking' | 'ready' | 'approved' | 'closed';

export interface RosterRowView {
  id: string;
  email: string;
  name: string;
  state: RosterStateView;
  /** "Sent Dec 8" or "Accepted Dec 9". */
  when: string;
  canResend: boolean;
  applicationId: string | null;
}

const STATE_TEXT: Record<RosterStateView, string> = {
  invited: 'Invited',
  unsent: 'Not sent',
  checking: 'Accepted, we are checking their page',
  ready: 'Accepted, ready to approve',
  approved: 'On your list',
  closed: 'Not on your list',
};

const STATE_TONE: Record<RosterStateView, string> = {
  invited: 'border-zinc-200 bg-zinc-50 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
  unsent: 'border-red-200 bg-red-50 text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200',
  checking: 'border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-200',
  ready: 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200',
  approved: 'border-green-200 bg-green-50 text-green-900 dark:border-green-900/60 dark:bg-green-950/40 dark:text-green-200',
  closed: 'border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400',
};

type Result = { ok: true; message?: string } | { ok: false; error: string };

/** Everyone the market invited from its own list, where each stands, and the one-tap bulk approval. */
export function RosterList({ slug, rows, ready }: { slug: string; rows: RosterRowView[]; ready: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [, startTransition] = useTransition();

  function run(key: string, task: () => Promise<Result>) {
    if (busy) return;
    setBusy(key);
    setNotice(null);
    startTransition(async () => {
      try {
        const result = await task();
        setNotice(result.ok ? (result.message ? { tone: 'success', text: result.message } : null) : { tone: 'error', text: result.error });
        if (result.ok) router.refresh();
      } catch {
        setNotice({ tone: 'error', text: 'That did not go through. Check your connection and try again.' });
      } finally {
        setBusy(null);
      }
    });
  }

  return (
    <section aria-labelledby="roster-list" className="space-y-3">
      {ready > 0 ? (
        <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-amber-900/60 dark:bg-amber-950/30">
          <p className="text-sm text-amber-950 dark:text-amber-100">
            <span className="font-semibold">
              {ready} returning {ready === 1 ? 'vendor is' : 'vendors are'} ready.
            </span>{' '}
            They accepted your invitation. Approve them to put them on your market page.
          </p>
          <Button
            type="button"
            disabled={busy !== null}
            onClick={() => run('approve', () => approveReturningVendorsAction(slug))}
            className="h-11 shrink-0 bg-green-700 text-white hover:bg-green-800 dark:bg-green-600 dark:hover:bg-green-700"
          >
            {busy === 'approve' ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <CheckCheck aria-hidden="true" />}
            Approve {ready === 1 ? 'them' : `all ${ready}`}
          </Button>
        </div>
      ) : null}

      {notice ? (
        <p
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={cn(
            'rounded-lg border px-4 py-3 text-sm',
            notice.tone === 'error'
              ? 'border-red-200 bg-red-50 text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200'
              : 'border-green-200 bg-green-50 text-green-900 dark:border-green-900/60 dark:bg-green-950/40 dark:text-green-200',
          )}
        >
          {notice.text}
        </p>
      ) : null}

      <div className="rounded-xl border border-zinc-200 bg-white shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
        <h2 id="roster-list" className="border-b border-zinc-200 px-4 py-3 text-sm font-semibold dark:border-zinc-800">
          Invited vendors ({rows.length})
        </h2>
        <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
              <div className="min-w-0 flex-1 basis-48">
                <p className="truncate text-sm font-medium">
                  {row.applicationId && row.state !== 'checking' ? (
                    <Link href={`/dashboard/markets/${slug}/vendors/${row.applicationId}`} className="hover:underline">
                      {row.name || row.email}
                    </Link>
                  ) : (
                    row.name || row.email
                  )}
                </p>
                <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">{[row.name ? row.email : '', row.when].filter(Boolean).join(' · ')}</p>
                <span className={cn('mt-1.5 inline-flex rounded-full border px-2 py-0.5 text-xs font-medium', STATE_TONE[row.state])}>{STATE_TEXT[row.state]}</span>
              </div>
              {row.state === 'invited' || row.state === 'unsent' ? (
                <div className="flex gap-2">
                  {row.canResend ? (
                    <Button type="button" variant="outline" size="sm" className="h-11 sm:h-8" disabled={busy !== null} onClick={() => run(row.id, () => resendRosterInviteAction(slug, row.id))}>
                      {busy === row.id ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <Send aria-hidden="true" />}
                      {row.state === 'unsent' ? 'Send' : 'Send again'}
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-11 sm:size-8"
                    disabled={busy !== null}
                    aria-label={`Remove the invitation for ${row.name || row.email}`}
                    onClick={() => run(`${row.id}:x`, () => cancelRosterInviteAction(slug, row.id))}
                  >
                    {busy === `${row.id}:x` ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <X aria-hidden="true" />}
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
