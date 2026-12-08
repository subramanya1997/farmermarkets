import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAdmin } from '@/lib/organizer';
import { auditFeed } from '@/lib/marketAudit';
import { RevertButton } from '@/components/admin/RevertButton';
import { SectionDiff } from '@/components/admin/SectionDiff';
import { Muted, TimeAgo } from '@/components/admin/bits';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Activity',
  robots: { index: false, follow: false },
};

const KIND_LABELS: Record<string, string> = {
  listing: 'Listing',
  photo_added: 'Photo added',
  photo_removed: 'Photo removed',
  update_posted: 'Shopper update',
  update_edited: 'Shopper update edited',
};

const DIFF_LABELS = { before: 'Before', after: 'After', same: 'Nothing visible changed here.' };

/**
 * Everything markets published on their own, newest first, with what was
 * there before and one tap to put it back.
 */
export default async function AdminActivityPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const { market: raw } = await searchParams;
  const marketId = typeof raw === 'string' && raw.length <= 200 ? raw : undefined;
  const entries = await auditFeed({ marketId });

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Activity</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          What claimed markets published without review. Open one to see before and after, and undo it if it is wrong. To make a market wait for review
          again, use the switch on its admin page.
        </p>
        {marketId ? (
          <p className="text-sm">
            Showing one market.{' '}
            <Link href="/admin/activity" className="font-medium text-green-700 hover:underline dark:text-green-400">
              Show all
            </Link>
          </p>
        ) : null}
      </header>

      {entries.length === 0 ? (
        <p className="rounded-lg border bg-white px-4 py-10 text-center text-sm text-zinc-500 dark:bg-zinc-900 dark:text-zinc-400">
          Nothing yet. When a market&rsquo;s team publishes an edit, a photo or an update, it shows up here.
        </p>
      ) : (
        <ul className="space-y-3">
          {entries.map((entry) => (
            <li key={entry.id} className="rounded-lg border bg-white dark:bg-zinc-900">
              <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 space-y-0.5 text-sm">
                  <p className="font-medium">
                    {entry.market ? (
                      <Link href={`/admin/markets/${entry.market.slug}`} className="hover:underline">
                        {entry.market.name}
                      </Link>
                    ) : (
                      'A market no longer in the directory'
                    )}
                    {entry.market?.place ? <Muted> · {entry.market.place}</Muted> : null}
                  </p>
                  <p className="text-zinc-800 dark:text-zinc-200">
                    <span className="font-medium">{KIND_LABELS[entry.kind] ?? entry.kind}</span>
                    {entry.kind === 'listing' ? <>: {entry.summary}</> : null}
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {entry.actor ? entry.actor.name || entry.actor.email : 'Unknown account'}
                    {entry.actor?.name ? ` (${entry.actor.email})` : ''} · <TimeAgo date={entry.createdAt} />
                  </p>
                </div>
                {entry.revertedAt ? (
                  <span className="inline-flex w-fit shrink-0 items-center rounded-md border border-zinc-300 bg-zinc-50 px-1.5 py-0.5 text-xs font-medium text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                    Undone <TimeAgo date={entry.revertedAt} className="ml-1" />
                  </span>
                ) : entry.revertible ? (
                  <RevertButton id={entry.id} label={`${entry.market?.name ?? ''} ${entry.summary}`} />
                ) : null}
              </div>

              {entry.listing ? (
                <details className="border-t" open={entries.length <= 3}>
                  <summary className="cursor-pointer px-4 py-2.5 text-sm font-medium text-green-700 dark:text-green-400">Before and after</summary>
                  <div className="space-y-4 px-4 pb-4">
                    {entry.listing.sections.map((section) => (
                      <SectionDiff key={section} section={section} before={entry.listing!.before} after={entry.listing!.after} labels={DIFF_LABELS} />
                    ))}
                  </div>
                </details>
              ) : null}
              {entry.photo?.url && !entry.revertedAt ? (
                <div className="border-t px-4 py-3">
                  {/* A small preview of an organizer upload; next/image is not worth a remote pattern here. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={entry.photo.url} alt={entry.photo.alt ?? ''} loading="lazy" className="h-28 w-auto rounded-md border object-cover" />
                </div>
              ) : null}
              {entry.update ? (
                <div className="space-y-1.5 border-t px-4 py-3 text-sm">
                  {entry.update.before ? (
                    <p className="whitespace-pre-line text-zinc-500 line-through dark:text-zinc-400">{entry.update.before}</p>
                  ) : null}
                  {entry.update.after ? <p className="whitespace-pre-line text-zinc-800 dark:text-zinc-200">{entry.update.after}</p> : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
