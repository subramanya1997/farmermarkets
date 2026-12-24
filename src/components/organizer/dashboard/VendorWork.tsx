import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { absoluteUrl } from '@/lib/site';
import { TimeAgo } from '@/components/admin/bits';
import { buttonVariants } from '@/components/ui/button';
import { formatDay } from '@/components/organizer/season/bits';
import type { WaitingApplication } from '@/lib/vendors';
import type { SetupChecklist } from '@/lib/setupChecklist';
import type { homeAction } from './homeAction';
import { ShareApplication } from './SetupChecklist';

const link = 'inline-flex min-h-11 items-center text-sm font-medium text-green-700 hover:underline dark:text-green-400';
const primary = cn(buttonVariants(), 'bg-green-700 text-white hover:bg-green-800 dark:bg-green-600 dark:hover:bg-green-700');

function intakeStatus({ accepting, season }: SetupChecklist) {
  if (!accepting) return 'Applications paused for all seasons';
  if (!season) return 'Standard application open';
  if (season.paused) return 'Applications paused';
  if (season.privateDraft) return 'Private draft';
  if (season.window === 'closed') return 'Applications closed';
  if (season.window === 'not_yet') return season.applicationsOpenOn ? 'Opens ' + formatDay(season.applicationsOpenOn) : 'Scheduled';
  if (season.draft) return 'Draft saved · Standard application open';
  return 'Applications open';
}

export function VendorWork({ slug, queue, waiting, listed, intake, work }: {
  slug: string;
  queue: WaitingApplication[];
  waiting: number;
  listed: number;
  intake: SetupChecklist;
  work: ReturnType<typeof homeAction>;
}) {
  const base = '/dashboard/markets/' + slug;
  const { editor, action, active, open, setup } = work;
  const { season, accepting } = intake;
  const applicationUrl = absoluteUrl('/markets/' + slug + '/apply' + (season?.id ? '?season=' + season.id : ''));
  const copy = open && (
    <ShareApplication key={applicationUrl} slug={slug} applyUrl={applicationUrl} primary={action === 'share'} shared={active} />
  );
  const seasonLabel = season?.draft ? 'Continue setup' : setup ? 'Set up season' : 'Manage season';
  const title = waiting ? `${waiting} ${waiting === 1 ? 'application' : 'applications'} to review`
    : 'Vendor applications';
  return (
    <section aria-label="Vendor applications" className="min-w-0 rounded-xl border px-4 pt-4 pb-1 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
        <div className="min-w-0 flex-1 basis-56 wrap-anywhere">
          <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            {season && <>{season.name} · </>}{intakeStatus(intake)}
          </p>
        </div>
        {action === 'season' && <Link href={base + editor} className={primary}>{seasonLabel}</Link>}
        {action === 'checklist' && <Link href={base + '/vendors?tab=checklist'} className={primary}>Review pause</Link>}
        {action === 'share' && copy}
      </div>
      {queue.length > 0 && (
        <ul className="divide-y border-t">
          {queue.map((item, index) => (
            <li key={item.id}>
              <Link href={base + '/vendors/' + item.id} prefetch={false}
                className="group -mx-2 flex min-h-12 items-center gap-3 rounded-md px-2 py-3 text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-green-700">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium wrap-anywhere">{item.name}</span>
                  <span className="block text-xs leading-5 wrap-anywhere text-zinc-600 dark:text-zinc-400">
                    {item.season ? item.season + ' · ' : ''}<TimeAgo date={item.createdAt} />
                  </span>
                </span>
                <span className={index === 0 && action === 'review' ? primary : cn(link, 'gap-1 group-hover:underline')}>
                  Review <ChevronRight aria-hidden className="size-4" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <nav aria-label="Vendor tools" className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t py-1">
        <Link className={link} href={base + '/vendors'}>All applications</Link>
        {action !== 'season' && <Link className={link} href={base + editor}>{seasonLabel}</Link>}
        {!accepting && action !== 'checklist' && <Link className={link} href={base + '/vendors?tab=checklist'}>Review pause</Link>}
        <details className="min-w-0 open:w-full">
          <summary className="w-fit cursor-pointer py-3 text-sm font-medium text-green-700 dark:text-green-400">
            More<span className="sr-only"> vendor tools</span>
          </summary>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t pt-1 pb-2">
            <Link className={link} href={base + '/vendors?tab=vendors'}>{listed ? `Vendors (${listed})` : 'Vendors'}</Link>
            {active
              ? <Link className={link} href={base + '/messages'}>Message vendors</Link>
              : <Link className={link} href={base + '/roster'}>Import vendors</Link>}
            {action !== 'share' && copy}
          </div>
        </details>
      </nav>
    </section>
  );
}
