'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { applyAgainAction } from '@/app/(app)/vendor/markets/seasonActions';

/**
 * One tap for a returning vendor: apply for the season that just opened with
 * last season's answers and still-valid documents. If the new form asks
 * something they have not answered, they land on the form, already filled in.
 */
export function ReapplyButton({
  slug,
  seasonId,
  seasonName,
  marketName,
  className,
}: {
  slug: string;
  seasonId: string | null;
  seasonName: string;
  marketName: string;
  className?: string;
}) {
  const router = useRouter();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  function apply() {
    setMessage(null);
    startTransition(async () => {
      try {
        const result = await applyAgainAction(slug, seasonId);
        if (result.ok) {
          setMessage({ ok: true, text: result.message ?? 'Applied.' });
          router.refresh();
          return;
        }
        if (result.needsForm) {
          const season = seasonId ? `&season=${encodeURIComponent(seasonId)}` : '';
          router.push(`/vendor/markets/apply?market=${encodeURIComponent(slug)}${season}`);
          return;
        }
        setMessage({ ok: false, text: result.error });
      } catch {
        setMessage({ ok: false, text: 'That did not go through. Check your connection and try again.' });
      }
    });
  }

  return (
    <div className="flex min-w-0 flex-col gap-2">
      {message?.ok ? null : (
        <Button
          type="button"
          onClick={apply}
          disabled={isPending}
          aria-label={`Apply again to ${marketName} for the ${seasonName}`}
          className={className ?? 'h-11 w-full bg-green-700 text-white hover:bg-green-800 sm:w-auto dark:bg-green-700 dark:hover:bg-green-600'}
        >
          {isPending ? <Loader2 aria-hidden="true" className="animate-spin" /> : <RotateCcw aria-hidden="true" />}
          {isPending ? 'Applying' : 'Apply again'}
        </Button>
      )}
      <p aria-live="polite" className={message ? (message.ok ? 'text-sm font-medium text-green-800 dark:text-green-300' : 'text-sm font-medium text-red-700 dark:text-red-400') : 'sr-only'}>
        {message?.text ?? ''}
      </p>
    </div>
  );
}
