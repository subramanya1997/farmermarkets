'use client';

import { useState, useSyncExternalStore, useTransition } from 'react';
import Link from 'next/link';
import { Check, ChevronDown, ChevronRight, Copy, Images, ListChecks, Upload, UserPlus } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import type { SetupChecklist as SetupState } from '@/lib/setupChecklist';
import { cn } from '@/lib/utils';
import { markSetupStepAction } from '@/app/(app)/dashboard/setupActions';

const ROW = 'flex min-h-12 items-center gap-3 px-4 py-2 text-sm sm:px-5';
const ACTION = cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'h-11 sm:h-9');
const LINK = 'inline-flex min-h-11 items-center text-sm font-medium text-green-700 hover:underline dark:text-green-400';

const tasks = {
  listing: { icon: ListChecks, title: 'Check listing' },
  photo: { icon: Images, title: 'Add a photo' },
  vendors: { icon: Upload, title: 'Invite vendors' },
  team: { icon: UserPlus, title: 'Invite a teammate' },
};

function subscribe(onChange: () => void) {
  window.addEventListener('storage', onChange);
  return () => window.removeEventListener('storage', onChange);
}

// Hiding setup is a preference on this device, never a change for the rest of the team.
function useExpanded(slug: string, defaultOpen: boolean) {
  const key = 'organizer:setup:' + slug;
  const [local, setLocal] = useState<boolean>();
  const stored = useSyncExternalStore(subscribe, () => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }, () => null);
  const expanded = local ?? (stored === null ? defaultOpen : stored === 'open');
  function toggle() {
    setLocal(!expanded);
    try {
      localStorage.setItem(key, expanded ? 'closed' : 'open');
    } catch {
      // The toggle still works with browser storage disabled.
    }
  }
  return { expanded, toggle };
}

export function SetupChecklist({ slug, marketName, applyUrl, setup, address, hours }: {
  slug: string;
  marketName: string;
  applyUrl: string;
  setup: SetupState;
  address?: string;
  hours: string[];
}) {
  const { expanded, toggle } = useExpanded(slug, !setup.collapsed);
  const [copy, setCopy] = useState<'idle' | 'copied' | 'manual'>('idle');
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();
  const base = `/dashboard/markets/${slug}`;
  const remaining = setup.steps.filter((step) => !step.done);
  const done = setup.steps.length - remaining.length;

  function mark(step: 'listing' | 'link') {
    setError('');
    startTransition(async () => {
      try {
        // Changes are reflected only after the action revalidates the dashboard.
        const result = await markSetupStepAction(slug, step);
        if (!result.ok) setError(result.error);
      } catch {
        setError('Couldn’t save progress. Try again.');
      }
    });
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(applyUrl);
      setCopy('copied');
    } catch {
      setCopy('manual');
    }
  }

  return (
    <section aria-label={`Setup for ${marketName}`} className="border-t">
      <button type="button" aria-expanded={expanded} onClick={toggle}
        className={cn(ROW, 'w-full gap-2 text-left font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-800')}>
        Market setup
        <span className="text-xs font-normal text-zinc-600 dark:text-zinc-400">{done} of {setup.steps.length} done</span>
        <ChevronDown aria-hidden="true" className={cn('ml-auto size-4', expanded && 'rotate-180')} />
      </button>
      <ul hidden={!expanded} className="divide-y">
        {remaining.map(({ key }) => {
          const { icon: Icon, title } = tasks[key];
          const lead = (
            <>
              <Icon aria-hidden="true" className="size-4 shrink-0 text-green-700 dark:text-green-400" />
              <span className="flex-1 font-medium">{title}</span>
            </>
          );
          if (key === 'photo' || key === 'team') {
            return (
              <li key={key}>
                <Link href={key === 'photo' ? base + '#photos' : base + '/team#team-invite'} className={cn(ROW, 'hover:bg-zinc-50 dark:hover:bg-zinc-800')}>
                  {lead}
                  <ChevronRight aria-hidden="true" className="size-4" />
                </Link>
              </li>
            );
          }
          return (
            <li key={key} className={cn(ROW, 'flex-wrap gap-y-2 pb-3')}>
              <div className="flex w-full items-center gap-3 sm:w-auto sm:flex-1">{lead}</div>
              {key === 'listing' ? (
                <>
                  <div className="w-full pl-7 text-zinc-600 sm:order-last dark:text-zinc-400">
                    <p className="wrap-anywhere">{address || 'No street address listed'}</p>
                    {hours.length ? hours.map((line, i) => <p key={i}>{line}</p>) : <p>No hours listed</p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 pl-7 sm:pl-0">
                    <Button type="button" className={ACTION} variant="outline" disabled={pending} onClick={() => mark('listing')}>
                      <Check aria-hidden="true" /> Looks right
                    </Button>
                    <Link href={base + '#hours'} className={LINK}>Hours</Link>
                    <Link href={base + '#place'} className={LINK}>Address</Link>
                  </div>
                </>
              ) : !setup.accepting ? (
                <Link href={base + '/vendors?tab=checklist'} className={cn(LINK, 'pl-7 sm:pl-0')}>Review paused applications</Link>
              ) : (
                <>
                  <div className="flex flex-wrap gap-2 pl-7 sm:pl-0">
                    <Link href={base + '/roster'} className={ACTION}>Import list</Link>
                    <Button type="button" className={ACTION} variant="outline" onClick={copyLink} aria-label={`Copy vendor application link for ${marketName}`}>
                      {copy === 'copied' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                      {copy === 'copied' ? 'Copied' : 'Copy link'}
                    </Button>
                  </div>
                  {copy !== 'idle' ? (
                    <div className="w-full pl-7">
                      {copy === 'manual' ? (
                        <input readOnly aria-label="Vendor application link" value={applyUrl} onFocus={(event) => event.target.select()} className="h-11 w-full rounded-md border px-2" />
                      ) : null}
                      <span role="status" className="text-zinc-600 dark:text-zinc-400">
                        {copy === 'copied' ? 'Link copied. Share it with vendors.' : 'Select and copy this link to share.'}
                      </span>{' '}
                      <button type="button" className={LINK} disabled={pending} onClick={() => mark('link')}>I’ve shared it</button>
                    </div>
                  ) : null}
                </>
              )}
            </li>
          );
        })}
      </ul>
      {error ? <p role="alert" className="px-4 pb-3 text-sm text-red-700 dark:text-red-400">{error}</p> : null}
    </section>
  );
}
