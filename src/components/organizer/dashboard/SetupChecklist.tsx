'use client';

import type { ReactNode } from 'react';
import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, ChevronRight, Copy, Images, ListChecks, Upload, UserPlus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { dismissSetupAction, markSetupStepAction } from '@/app/(app)/dashboard/setupActions';

type StepKey = 'listing' | 'photo' | 'vendors' | 'team';

const ROW = 'flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left outline-none sm:px-5';
const TAP = 'hover:bg-zinc-50 focus-visible:bg-zinc-50 dark:hover:bg-zinc-800/50 dark:focus-visible:bg-zinc-800/50';

/**
 * The first steps for a newly claimed market, on its dashboard card. Each
 * step is one tap; the list goes away when it is finished or dismissed.
 */
export function SetupChecklist({
  slug,
  marketName,
  applyUrl,
  steps,
}: {
  slug: string;
  marketName: string;
  /** The market's vendor apply link, copied from the vendors step. */
  applyUrl: string;
  steps: { key: StepKey; done: boolean }[];
}) {
  const router = useRouter();
  const [local, setLocal] = useState<Partial<Record<StepKey, boolean>>>({});
  const [hidden, setHidden] = useState(false);
  const [copied, setCopied] = useState(false);
  const [, startTransition] = useTransition();
  const base = `/dashboard/markets/${slug}`;
  const isDone = (step: { key: StepKey; done: boolean }) => step.done || Boolean(local[step.key]);
  const done = steps.filter(isDone).length;

  if (hidden) return null;

  function mark(step: 'listing' | 'link', key: StepKey) {
    setLocal((current) => ({ ...current, [key]: true }));
    startTransition(async () => {
      await markSetupStepAction(slug, step);
      router.refresh();
    });
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(applyUrl);
      setCopied(true);
      mark('link', 'vendors');
    } catch {
      setCopied(false);
    }
  }

  function dismiss() {
    setHidden(true);
    startTransition(async () => {
      await dismissSetupAction(slug);
      router.refresh();
    });
  }

  const content: Record<StepKey, { icon: ReactNode; title: string; detail: string; body: ReactNode }> = {
    listing: {
      icon: <ListChecks />,
      title: 'Check your listing',
      detail: 'Make sure the days, hours and contact are right.',
      body: (
        <div className="flex shrink-0 gap-2">
          <Button type="button" variant="outline" size="sm" className="h-10 sm:h-8" onClick={() => mark('listing', 'listing')}>
            Looks right
          </Button>
          <Link href={`${base}#hours`} className="inline-flex h-10 items-center rounded-md px-2 text-sm font-medium text-green-700 hover:underline sm:h-8 dark:text-green-400">
            Edit
          </Link>
        </div>
      ),
    },
    photo: {
      icon: <Images />,
      title: 'Add a photo',
      detail: 'Listings with photos get more visits.',
      body: null,
    },
    vendors: {
      icon: <Upload />,
      title: 'Bring your vendors',
      detail: copied ? 'Link copied. Paste it in an email or a group chat.' : 'Import your vendor list, or copy your apply link.',
      body: (
        <div className="flex shrink-0 gap-2">
          <Link
            href={`${base}/roster`}
            className="inline-flex h-10 items-center rounded-md border border-zinc-200 bg-white px-3 text-sm font-medium shadow-xs hover:bg-zinc-50 sm:h-8 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800"
          >
            Import
          </Link>
          <Button type="button" variant="outline" size="sm" className="h-10 sm:h-8" onClick={copyLink} aria-label={`Copy the vendor apply link for ${marketName}`}>
            {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            {copied ? 'Copied' : 'Copy link'}
          </Button>
        </div>
      ),
    },
    team: {
      icon: <UserPlus />,
      title: 'Invite a teammate',
      detail: 'Give a co-manager or a market-day helper their own sign in.',
      body: null,
    },
  };
  const hrefs: Partial<Record<StepKey, string>> = { photo: `${base}#photos`, team: `${base}/team` };

  return (
    <section aria-label={`Get set up: ${marketName}`} className="border-t">
      <div className="flex items-center justify-between gap-3 px-4 pt-3 sm:px-5">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold">Get set up</h3>
          <div className="mt-1.5 flex items-center gap-2">
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={steps.length}
              aria-valuenow={done}
              aria-label="Setup progress"
              className="h-1.5 w-full max-w-40 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800"
            >
              <div className="h-full rounded-full bg-green-600 transition-[width]" style={{ width: `${(done / steps.length) * 100}%` }} />
            </div>
            <span className="text-xs text-zinc-500 tabular-nums dark:text-zinc-400">
              {done} of {steps.length} done
            </span>
          </div>
        </div>
        <Button type="button" variant="ghost" size="icon" onClick={dismiss} aria-label="Hide the setup list" className="size-11 shrink-0 text-zinc-500 sm:size-8">
          <X aria-hidden="true" />
        </Button>
      </div>
      <ul className="mt-2 divide-y">
        {steps.map((step) => {
          const item = content[step.key];
          const finished = isDone(step);
          const href = hrefs[step.key];
          const lead = (
            <>
              <span
                aria-hidden="true"
                className={cn(
                  'flex size-9 shrink-0 items-center justify-center rounded-full [&_svg]:size-4',
                  finished ? 'bg-green-600 text-white' : 'bg-green-50 text-green-800 dark:bg-green-950/50 dark:text-green-300',
                )}
              >
                {finished ? <Check /> : item.icon}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn('block text-sm font-medium', finished && 'text-zinc-500 line-through dark:text-zinc-400')}>{item.title}</span>
                {finished ? <span className="sr-only">Done</span> : <span className="block text-xs text-zinc-500 dark:text-zinc-400">{item.detail}</span>}
              </span>
            </>
          );
          return (
            <li key={step.key}>
              {finished ? (
                <div className={ROW}>{lead}</div>
              ) : href ? (
                <Link href={href} className={cn(ROW, TAP)}>
                  {lead}
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-zinc-400" />
                </Link>
              ) : (
                <div className={cn(ROW, 'flex-wrap')}>
                  {lead}
                  <div className="w-full pl-12 sm:w-auto sm:pl-0">{item.body}</div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
