'use client';

import { useId, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Switch } from '@/components/ui/switch';
import { setMarketReviewAction } from '@/app/(app)/admin/activity/actions';

/** Per market: on means this market's edits and photos wait for an admin again. */
export function ReviewSwitch({ slug, required }: { slug: string; required: boolean }) {
  const router = useRouter();
  const id = useId();
  const [on, setOn] = useState(required);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function change(next: boolean) {
    setOn(next);
    setError(null);
    startTransition(async () => {
      const result = await setMarketReviewAction(slug, next);
      if (!result.ok) {
        setOn(!next);
        setError(result.error);
      }
      router.refresh();
    });
  }

  return (
    <div className="space-y-1.5 px-4 py-3">
      <div className="flex min-h-11 items-center justify-between gap-3 sm:min-h-0">
        <label htmlFor={id} className="text-sm font-medium">
          Review this market&rsquo;s edits first
        </label>
        <Switch id={id} checked={on} onCheckedChange={change} disabled={pending} />
      </div>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        {on
          ? 'On. Their listing edits and photos wait in your review queue before they go live.'
          : 'Off. Owners and managers publish edits and photos right away. You see each one under Activity and can undo it.'}
      </p>
      {error ? (
        <p role="alert" className="text-xs text-red-700 dark:text-red-400">
          {error}
        </p>
      ) : null}
    </div>
  );
}
