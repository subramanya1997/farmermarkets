'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { LoaderCircle, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { revertAuditEntryAction } from '@/app/(app)/admin/activity/actions';

/** One tap puts a self-published change back to what it was. */
export function RevertButton({ id, label }: { id: string; label: string }) {
  const router = useRouter();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function revert() {
    setResult(null);
    startTransition(async () => {
      const response = await revertAuditEntryAction(id);
      setResult(response.ok ? { ok: true, text: response.message ?? 'Undone.' } : { ok: false, text: response.error });
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <Button type="button" variant="outline" size="sm" onClick={revert} disabled={pending || result?.ok} className="h-11 sm:h-8" aria-label={`Undo: ${label}`}>
        {pending ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <Undo2 aria-hidden="true" />}
        Undo
      </Button>
      {result ? (
        <p role={result.ok ? 'status' : 'alert'} className={result.ok ? 'text-xs text-green-700 dark:text-green-400' : 'text-xs text-red-700 dark:text-red-400'}>
          {result.text}
        </p>
      ) : null}
    </div>
  );
}
