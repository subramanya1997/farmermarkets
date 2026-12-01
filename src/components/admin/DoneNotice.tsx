import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';

const DONE_MESSAGES: Record<string, string> = {
  'claim-approved': 'Claim approved. The organizer can now edit the listing.',
  'claim-rejected': 'Claim rejected.',
  'change-published': 'Published. The live page updates within a minute.',
  'change-rejected': 'Update rejected.',
  'vendor-published': 'Vendor profile published. The vendor has been emailed.',
  'vendor-rejected': 'Vendor profile rejected. The vendor has been emailed your note.',
};

/**
 * The green line after a decision. On the queue it can be dismissed; on a
 * review page it says this is the next one waiting and links back to the queue.
 */
export function DoneNotice({ done, next = false }: { done: string | string[] | undefined; next?: boolean }) {
  const message = typeof done === 'string' ? DONE_MESSAGES[done] : undefined;
  if (!message) return null;
  return (
    <div
      role="status"
      className="flex items-center justify-between gap-3 rounded-lg border border-green-200 bg-green-50 px-4 py-2.5 text-sm text-green-900 dark:border-green-800/60 dark:bg-green-950/40 dark:text-green-100"
    >
      <span className="flex items-start gap-2">
        <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          {message}
          {next ? ' Here is the next one waiting.' : ''}
        </span>
      </span>
      <Link href="/admin/review" className="inline-flex min-h-11 shrink-0 items-center text-xs underline-offset-2 hover:underline sm:min-h-0">
        {next ? 'Back to queue' : 'Dismiss'}
      </Link>
    </div>
  );
}
