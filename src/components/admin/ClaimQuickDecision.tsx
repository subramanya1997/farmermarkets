'use client';

import { useId, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, LoaderCircle, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { decideClaimAction } from '@/app/(app)/admin/actions';

/**
 * Approve or reject a claim straight from the queue row. Rejecting asks for a
 * short note first, which is emailed to the organizer, as on the full page.
 */
export function ClaimQuickDecision({ id, marketName }: { id: string; marketName: string }) {
  const router = useRouter();
  const noteId = useId();
  const errorId = useId();
  const noteRef = useRef<HTMLInputElement>(null);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [choice, setChoice] = useState<'approve' | 'reject' | null>(null);
  const [isPending, startTransition] = useTransition();

  function decide(approve: boolean) {
    setError(null);
    if (!approve && !note.trim()) {
      setError('Add a short note so the organizer knows why.');
      noteRef.current?.focus();
      return;
    }
    setChoice(approve ? 'approve' : 'reject');
    startTransition(async () => {
      const result = await decideClaimAction(id, approve, approve ? undefined : note.trim(), true);
      setChoice(null);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setDone(approve ? 'Approved' : 'Rejected');
      router.refresh();
    });
  }

  if (done) {
    return (
      <p role="status" className="text-sm text-green-700 md:text-right dark:text-green-400">
        {done}
      </p>
    );
  }

  if (rejecting) {
    return (
      <div className="flex w-full flex-col gap-1.5 md:w-64">
        <Label htmlFor={noteId} className="text-xs font-normal text-zinc-600 dark:text-zinc-400">
          Why? Emailed to the organizer.
        </Label>
        <Input
          id={noteId}
          ref={noteRef}
          autoFocus
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={1000}
          disabled={isPending}
          aria-invalid={Boolean(error && !note.trim()) || undefined}
          aria-describedby={error ? errorId : undefined}
          className="h-11 sm:h-9"
        />
        {error ? (
          <p id={errorId} role="alert" className="text-xs text-red-700 dark:text-red-400">
            {error}
          </p>
        ) : null}
        <div className="flex gap-2">
          <Button type="button" size="sm" variant="destructive" onClick={() => decide(false)} disabled={isPending} className="h-11 flex-1 sm:h-8">
            {isPending && choice === 'reject' ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <X aria-hidden="true" />}
            Reject
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setRejecting(false);
              setError(null);
            }}
            disabled={isPending}
            className="h-11 flex-1 sm:h-8"
          >
            Cancel
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1 md:items-end">
      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          onClick={() => decide(true)}
          disabled={isPending}
          aria-label={`Approve claim for ${marketName}`}
          className="h-11 flex-1 bg-green-700 text-white hover:bg-green-800 sm:h-8 md:flex-none dark:bg-green-700 dark:hover:bg-green-600"
        >
          {isPending && choice === 'approve' ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />}
          Approve
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => setRejecting(true)}
          disabled={isPending}
          aria-label={`Reject claim for ${marketName}`}
          className="h-11 flex-1 text-red-700 hover:text-red-800 sm:h-8 md:flex-none dark:text-red-400"
        >
          <X aria-hidden="true" />
          Reject
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-xs text-red-700 dark:text-red-400">
          {error}
        </p>
      ) : null}
    </div>
  );
}
