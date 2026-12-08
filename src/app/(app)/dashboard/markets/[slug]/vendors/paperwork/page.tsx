import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft, ClipboardList } from 'lucide-react';
import { getPublishedMarket, requireOrganizer } from '@/lib/organizer';
import { complianceBoard } from '@/lib/compliance';
import { getChecklist } from '@/lib/vendors';
import { buttonVariants } from '@/components/ui/button';
import { ComplianceBoard } from '@/components/compliance/ComplianceBoard';
import { PaperworkTabs } from '@/components/compliance/PaperworkTabs';
import { RulesEditor } from '@/components/compliance/RulesEditor';
import { EmptyPanel, readPaperworkTab } from '@/components/compliance/bits';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Vendor paperwork',
  robots: { index: false, follow: false },
};

export default async function PaperworkPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const { slug } = await params;
  const { tab } = await searchParams;
  const user = await requireOrganizer(`/dashboard/markets/${slug}/vendors/paperwork`);
  const market = await getPublishedMarket(slug);
  if (!market) notFound();
  const [board, checklist] = await Promise.all([complianceBoard(user, market), getChecklist(market.id)]);
  if (!board) notFound();

  const active = checklist.items.filter((item) => !item.archived);
  const archivedIds = checklist.items.filter((item) => item.archived).map((item) => item.id);
  const base = `/dashboard/markets/${market.slug}/vendors`;
  // Vendors with something expired, missing or waiting on the organizer.
  const attention = board.vendors.filter((vendor) => vendor.buckets.some((bucket) => bucket === 'expired' || bucket === 'missing' || bucket === 'waiting')).length;

  return (
    <div className="mx-auto flex max-w-3xl min-w-0 flex-col gap-4">
      <header className="min-w-0">
        <Link href={base} className="inline-flex min-h-9 items-center gap-1 text-sm font-medium text-green-700 hover:underline dark:text-green-400">
          <ChevronLeft aria-hidden="true" className="size-4" />
          Vendors
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight break-words">Paperwork</h1>
        <p className="text-sm break-words text-zinc-600 dark:text-zinc-400">{market.name}</p>
      </header>

      <PaperworkTabs
        // A link to `?tab=rules` from inside the page lands on that tab.
        key={readPaperworkTab(tab)}
        initialTab={readPaperworkTab(tab)}
        attention={attention}
        rulesCount={active.length}
        board={
          active.length === 0 ? (
            <EmptyPanel
              icon={<ClipboardList aria-hidden="true" />}
              title="No rules yet"
              action={
                <Link href={`${base}/paperwork?tab=rules`} className={cn(buttonVariants(), 'h-11 bg-green-700 px-5 text-white hover:bg-green-800 dark:bg-green-700 dark:hover:bg-green-600')}>
                  Turn on rules
                </Link>
              }
            >
              Pick what your market asks vendors for, like liability insurance or an egg license. Then this board shows who is missing what and
              what is about to expire.
            </EmptyPanel>
          ) : (
            <ComplianceBoard slug={market.slug} board={board} />
          )
        }
        rules={<RulesEditor key={JSON.stringify(active)} slug={market.slug} items={active} archivedIds={archivedIds} />}
      />
    </div>
  );
}
