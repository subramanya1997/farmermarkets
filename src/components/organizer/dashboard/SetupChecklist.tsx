'use client';

import { useState, useSyncExternalStore, useTransition } from 'react';
import Link from 'next/link';
import { Check, ChevronDown, ChevronRight, Copy, Images, ListChecks, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { SetupChecklist as SetupState } from '@/lib/setupChecklist';
import { cn } from '@/lib/utils';
import { markSetupStepAction } from '@/app/(app)/dashboard/setupActions';

const ROW = 'flex min-h-12 items-center gap-3 py-2 text-sm';
const LINK = 'inline-flex min-h-11 items-center text-sm font-medium text-green-700 hover:underline dark:text-green-400';

const tasks = {
  listing: { icon: ListChecks, title: 'Check listing' },
  photo: { icon: Images, title: 'Add a photo' },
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

function useSetupStep(slug: string, step: 'listing' | 'link') {
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();
  function mark(onSuccess?: () => void) {
    setError('');
    startTransition(async () => {
      try {
        // Changes are reflected only after the action revalidates the dashboard.
        const result = await markSetupStepAction(slug, step);
        if (!result.ok) setError(result.error);
        else onSuccess?.();
      } catch {
        setError('Couldn’t save progress. Try again.');
      }
    });
  }
  return { pending, error, mark };
}

export function SetupChecklist({ slug, marketName, setup, address, hours }: {
  slug: string;
  marketName: string;
  setup: SetupState;
  address?: string;
  hours: string[];
}) {
  const { expanded, toggle } = useExpanded(slug, !setup.collapsed);
  const { pending, error, mark } = useSetupStep(slug, 'listing');
  const base = `/dashboard/markets/${slug}`;
  const remaining = setup.steps.filter((step) => !step.done);
  const done = setup.steps.length - remaining.length;

  if (!remaining.length) return null;

  return (
    <section aria-label={`Setup for ${marketName}`} className="rounded-xl border px-4 py-1 sm:px-5">
      <button type="button" aria-expanded={expanded} onClick={toggle}
        className="flex min-h-14 w-full flex-wrap items-center gap-x-3 gap-y-1 py-3 text-left">
        <span className="font-semibold tracking-tight">Listing and team</span>
        <span className="ml-auto flex items-center gap-3">
          <span aria-hidden="true" className="hidden h-1.5 w-32 overflow-hidden rounded-full bg-muted sm:block">
            <span className="block h-full rounded-full bg-green-700 dark:bg-green-500" style={{ width: (100 * done / setup.steps.length) + '%' }} />
          </span>
          <span className="text-sm text-zinc-600 dark:text-zinc-400">{done} of {setup.steps.length} done</span>
          <ChevronDown aria-hidden="true" className={cn('size-4', expanded && 'rotate-180')} />
        </span>
      </button>
      <ul hidden={!expanded} className="divide-y border-t">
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
              <div className="w-full pl-7 text-zinc-600 sm:order-last dark:text-zinc-400">
                <p className="wrap-anywhere">{address || 'No street address listed'}</p>
                {hours.length ? hours.map((line, i) => <p key={i}>{line}</p>) : <p>No hours listed</p>}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 pl-7 sm:pl-0">
                <Button type="button" variant="outline" disabled={pending} onClick={() => mark()}>
                  <Check aria-hidden="true" /> Looks right
                </Button>
                <Link href={base + '#hours'} className={LINK}>Hours</Link>
                <Link href={base + '#place'} className={LINK}>Address and map pin</Link>
              </div>
            </li>
          );
        })}
      </ul>
      {error ? <p role="alert" className="pb-3 text-sm text-red-700 dark:text-red-400">{error}</p> : null}
    </section>
  );
}

export function ShareApplication({ slug, applyUrl, primary, shared }: {
  slug: string;
  applyUrl: string;
  primary: boolean;
  shared: boolean;
}) {
  const [copy, setCopy] = useState<'idle' | 'copied' | 'manual'>('idle');
  const { pending, error, mark } = useSetupStep(slug, 'link');
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(applyUrl);
      setCopy('copied');
    } catch {
      setCopy('manual');
    }
  }
  return (
    <div className="min-w-0 max-w-full text-sm">
      <Button type="button" variant="outline" onClick={copyLink}
        className={cn(primary && 'border-green-700 bg-green-700 text-white hover:bg-green-800 hover:text-white dark:bg-green-700')}>
        {copy === 'copied' ? <Check aria-hidden /> : <Copy aria-hidden />}
        {copy === 'copied' ? 'Link copied' : 'Copy application link'}
      </Button>
      {copy === 'manual' && (
        <input readOnly aria-label="Vendor application link" value={applyUrl} onFocus={(event) => event.target.select()} className="market-control mt-2 block w-full border px-3" />
      )}
      <span role="status" className="sr-only">{copy === 'copied' ? 'Link copied' : copy === 'manual' ? 'Select and copy this link.' : ''}</span>
      {copy !== 'idle' && !shared && (
        <div><button type="button" className={LINK} disabled={pending} onClick={() => mark(() => setCopy('idle'))}>I’ve shared it</button></div>
      )}
      {error && <p role="alert" className="text-red-700 dark:text-red-400">{error}</p>}
    </div>
  );
}
