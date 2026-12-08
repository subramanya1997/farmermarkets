/** Small presentational pieces for the Messages screens (organizer, vendor and admin). Server-safe. */
import type { ReactNode } from 'react';
import { DELIVERY_LABELS, messageParagraphs, type DeliveryCounts, type DeliveryStatus } from '@/lib/messageRules';
import { cn } from '@/lib/utils';

const PILL_TONES: Record<DeliveryStatus, string> = {
  queued: 'border-zinc-200 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
  sent: 'border-zinc-200 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
  delivered: 'border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-200',
  opened: 'border-green-200 bg-green-50 text-green-900 dark:border-green-900/60 dark:bg-green-950/40 dark:text-green-200',
  bounced: 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300',
  failed: 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300',
  not_emailed: 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200',
};

export function DeliveryPill({ status }: { status: DeliveryStatus }) {
  return (
    <span className={cn('inline-flex w-fit shrink-0 items-center rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap', PILL_TONES[status])}>
      {DELIVERY_LABELS[status]}
    </span>
  );
}

/** What a status means, in a sentence, for the line under a recipient's name. */
export function deliveryNote(recipient: { status: DeliveryStatus; detail: string | null; readInDashboard: boolean; complained: boolean }): string {
  const notes: string[] = [];
  if (recipient.status === 'not_emailed') {
    notes.push(recipient.detail === 'opted_out' ? 'Turned off email from this market' : 'No confirmed email address');
  } else if ((recipient.status === 'bounced' || recipient.status === 'failed') && recipient.detail) {
    notes.push(recipient.detail);
  }
  if (recipient.complained) notes.push('Marked it as spam, so email is now off');
  if (recipient.readInDashboard) notes.push('Read in their dashboard');
  return notes.join('. ');
}

/** "12 emailed, 9 delivered, 4 opened, 1 bounced" with zero parts left out. */
export function countsLine(counts: DeliveryCounts): string {
  const parts = [`${counts.sent} emailed`];
  if (counts.delivered) parts.push(`${counts.delivered} delivered`);
  if (counts.opened) parts.push(`${counts.opened} opened`);
  if (counts.bounced) parts.push(`${counts.bounced} bounced`);
  if (counts.queued) parts.push(`${counts.queued} sending`);
  if (counts.notEmailed) parts.push(`${counts.notEmailed} email off`);
  return parts.join(', ');
}

/** The four numbers at the top of a sent message. */
export function CountTiles({ counts }: { counts: DeliveryCounts }) {
  const tiles: [string, number, string][] = [
    ['Emailed', counts.sent, 'text-zinc-900 dark:text-zinc-50'],
    ['Delivered', counts.delivered, 'text-sky-800 dark:text-sky-300'],
    ['Opened', counts.opened, 'text-green-800 dark:text-green-300'],
    ['Bounced', counts.bounced, counts.bounced ? 'text-red-700 dark:text-red-400' : 'text-zinc-900 dark:text-zinc-50'],
  ];
  return (
    <dl className="grid grid-cols-4 divide-x divide-zinc-200 overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xs dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
      {tiles.map(([label, value, tone]) => (
        <div key={label} className="flex min-w-0 flex-col items-center px-1 py-3">
          <dd className={cn('text-xl font-semibold tabular-nums', tone)}>{value}</dd>
          <dt className="text-xs text-zinc-600 dark:text-zinc-400">{label}</dt>
        </div>
      ))}
    </dl>
  );
}

/** A message's words, as plain text paragraphs. */
export function MessageBody({ body, className }: { body: string; className?: string }) {
  return (
    <div className={cn('space-y-3 text-[15px] leading-6 break-words text-zinc-800 dark:text-zinc-200', className)}>
      {messageParagraphs(body).map((paragraph, index) => (
        <p key={index} className="whitespace-pre-line">
          {paragraph}
        </p>
      ))}
    </div>
  );
}

export function MessagesEmpty({ icon, title, children, action }: { icon: ReactNode; title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed border-zinc-300 bg-white px-5 py-8 text-center dark:border-zinc-700 dark:bg-zinc-900">
      <span className="flex size-11 items-center justify-center rounded-full bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">{icon}</span>
      <p className="mt-3 text-sm font-semibold text-zinc-900 dark:text-zinc-100">{title}</p>
      <p className="mt-1 max-w-md text-sm text-zinc-600 dark:text-zinc-400">{children}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export const CARD = 'rounded-xl border border-zinc-200 bg-white shadow-xs dark:border-zinc-800 dark:bg-zinc-900';
