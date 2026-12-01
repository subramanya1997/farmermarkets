import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Store } from 'lucide-react';
import { adminEditedMarkets, requireAdmin } from '@/lib/organizer';
import { SECTION_LABELS, type ListingSection } from '@/lib/listingEdits';
import { MarketSearch } from '@/components/admin/MarketSearch';
import { Muted, Panel, TimeAgo } from '@/components/admin/bits';
import { placeLabel } from '@/components/admin/format';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Markets',
  robots: { index: false, follow: false },
};

const SHOWN_SECTIONS = 3;

export default async function AdminMarketsPage() {
  await requireAdmin();
  const rows = await adminEditedMarkets();

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <h1 className="sr-only">Markets</h1>

      <section aria-label="Find a market">
        <MarketSearch />
      </section>

      <Panel title={`Edited or managed (${rows.length})`}>
        {rows.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
            <Store aria-hidden="true" className="size-7 text-zinc-400" />
            <p className="font-medium">No market has edits or organizers yet</p>
            <p className="max-w-md text-sm text-zinc-500 dark:text-zinc-400">Search for any market above to edit it. It shows up here once you publish.</p>
          </div>
        ) : (
          <>
            {/* Phones: one tappable row per market instead of a table that scrolls sideways. */}
            <ul className="divide-y sm:hidden">
              {rows.map(({ market, updatedAt, sections, managers }) => (
                <li key={market.id}>
                  <Link
                    href={`/admin/markets/${market.slug}`}
                    className="flex items-start justify-between gap-3 px-4 py-3 text-sm active:bg-zinc-50 dark:active:bg-zinc-800/50"
                  >
                    <span className="min-w-0 space-y-0.5">
                      <span className="block font-medium break-words">{market.name}</span>
                      <span className="block text-xs text-zinc-500 dark:text-zinc-400">{placeLabel(market) || 'No city on file'}</span>
                      <span className="block text-xs text-zinc-600 dark:text-zinc-400">
                        {sectionList(sections)}
                        {managers ? `, ${managers} ${managers === 1 ? 'manager' : 'managers'}` : ''}
                      </span>
                      {updatedAt ? (
                        <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                          Edited <TimeAgo date={updatedAt} />
                        </span>
                      ) : null}
                    </span>
                    <ArrowRight aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-zinc-400" />
                  </Link>
                </li>
              ))}
            </ul>

            <table className="hidden w-full table-fixed text-sm sm:table">
              <thead>
                <tr className="border-b text-left text-xs text-zinc-500 dark:text-zinc-400">
                  <th scope="col" className="w-[34%] px-4 py-2 font-medium">Market</th>
                  <th scope="col" className="px-4 py-2 font-medium">Edited sections</th>
                  <th scope="col" className="w-24 px-4 py-2 text-right font-medium">Managers</th>
                  <th scope="col" className="w-32 px-4 py-2 font-medium">Last edited</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map(({ market, updatedAt, sections, managers }) => (
                  <tr key={market.id} className="align-top hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                    <td className="px-4 py-2.5">
                      <Link href={`/admin/markets/${market.slug}`} className="block truncate font-medium text-green-700 hover:underline dark:text-green-400">
                        {market.name}
                      </Link>
                      <div className="truncate text-xs text-zinc-500 dark:text-zinc-400">{placeLabel(market) || 'No city on file'}</div>
                    </td>
                    <td className="px-4 py-2.5 text-zinc-700 dark:text-zinc-300">{sections.length ? sectionList(sections) : <Muted>None</Muted>}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{managers || <Muted>0</Muted>}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap text-zinc-600 dark:text-zinc-400">
                      {updatedAt ? <TimeAgo date={updatedAt} /> : <Muted>Never</Muted>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </Panel>
    </div>
  );
}

/** "Hours, Payments, Photos +2 more", or "No edits" for a market that only has managers. */
function sectionList(sections: ListingSection[]): string {
  if (sections.length === 0) return 'No edits';
  const labels = sections.map((section) => SECTION_LABELS[section]);
  const extra = labels.length - SHOWN_SECTIONS;
  return labels.slice(0, SHOWN_SECTIONS).join(', ') + (extra > 0 ? ` +${extra} more` : '');
}
