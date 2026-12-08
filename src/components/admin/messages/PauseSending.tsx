'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { LoaderCircle, Pause, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { setMarketSendingPausedAction } from '@/app/(app)/admin/messages/actions';

/** Pause (with an optional reason the organizer sees) or resume one market's sending. */
export function PauseSending({ marketId, marketName, paused }: { marketId: string; marketName: string; paused: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function run(next: boolean) {
    setError(null);
    startTransition(async () => {
      const result = await setMarketSendingPausedAction(marketId, next, reason);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setOpen(false);
      setReason('');
      router.refresh();
    });
  }

  if (paused) {
    return (
      <div className="flex flex-col items-end gap-1">
        <Button type="button" variant="outline" onClick={() => run(false)} disabled={isPending} className="h-11 sm:h-9">
          {isPending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Play aria-hidden="true" />}
          Let them send again
        </Button>
        {error ? <p role="alert" className="text-xs text-red-700 dark:text-red-400">{error}</p> : null}
      </div>
    );
  }

  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)} className="h-11 sm:h-9">
        <Pause aria-hidden="true" />
        Pause sending
      </Button>
      <Dialog open={open} onOpenChange={(next) => (isPending ? undefined : setOpen(next))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Pause messages from {marketName}?</DialogTitle>
            <DialogDescription>Its organizers cannot send anything until you let them again. They see that sending is paused, and your reason.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="pause-reason">Reason (optional)</Label>
            <Input id="pause-reason" value={reason} maxLength={300} onChange={(event) => setReason(event.target.value)} className="h-11 sm:h-9" />
          </div>
          {error ? <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p> : null}
          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={isPending} className="h-11 sm:h-9">
              Cancel
            </Button>
            <Button type="button" onClick={() => run(true)} disabled={isPending} className="h-11 sm:h-9">
              {isPending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Pause aria-hidden="true" />}
              Pause sending
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
