'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { answerTeamInviteAction } from '@/app/(app)/dashboard/join/[inviteId]/actions';

/** Accept or decline a team invitation: one tap each. */
export function JoinTeam({ inviteId }: { inviteId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'accept' | 'decline' | null>(null);
  const [, startTransition] = useTransition();

  function answer(accept: boolean) {
    if (busy) return;
    setBusy(accept ? 'accept' : 'decline');
    setError(null);
    startTransition(async () => {
      try {
        const result = await answerTeamInviteAction(inviteId, accept);
        if (!result.ok) {
          setError(result.error);
          setBusy(null);
          return;
        }
        router.push(accept && result.slug ? `/dashboard/markets/${result.slug}` : '/dashboard');
        router.refresh();
      } catch {
        setError('That did not go through. Check your connection and try again.');
        setBusy(null);
      }
    });
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <Button
          type="button"
          onClick={() => answer(true)}
          disabled={busy !== null}
          className="h-12 bg-green-700 text-white hover:bg-green-800 sm:order-2 dark:bg-green-600 dark:hover:bg-green-700"
        >
          {busy === 'accept' ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : null}
          Join the team
        </Button>
        <Button type="button" variant="outline" onClick={() => answer(false)} disabled={busy !== null} className="h-12">
          {busy === 'decline' ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : null}
          No thanks
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      ) : null}
    </div>
  );
}
