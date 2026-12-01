'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCheck, LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { approvePhotosAction } from '@/app/(app)/admin/actions';

/**
 * Publishes every photo waiting in the queue with one tap. Approving is not
 * destructive (a photo can be removed later from the market), so there is no
 * extra confirm step; rejecting still happens one photo at a time.
 */
export function ApprovePhotosButton({ ids }: { ids: string[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function approveAll() {
    setError(null);
    startTransition(async () => {
      const result = await approvePhotosAction(ids);
      if (!result.ok) setError(result.error);
      // Some were left for their claim: say so, since they stay on screen.
      else if ((result.approved ?? 0) < ids.length) setError(result.message ?? null);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button type="button" size="sm" variant="outline" onClick={approveAll} disabled={isPending || ids.length === 0} className="h-11 sm:h-8">
        {isPending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <CheckCheck aria-hidden="true" />}
        Approve all {ids.length}
      </Button>
      {error ? (
        <p role="alert" className="text-xs text-red-700 dark:text-red-400">
          {error}
        </p>
      ) : null}
    </div>
  );
}
