/** One sent message: the numbers, the words, and each vendor's delivery status. Shared by the organizer and admin screens. Server-safe. */
import type { ReactNode } from 'react';
import type { MessageDetail } from '@/lib/marketMessages';
import { cn } from '@/lib/utils';
import { CARD, CountTiles, DeliveryPill, MessageBody, deliveryNote } from './bits';
import { RefreshButton } from './RefreshButton';

export function SentMessage({ message, meta }: { message: MessageDetail; meta: ReactNode }) {
  return (
    <>
      <header className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight break-words">{message.subject}</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">{meta}</p>
      </header>

      <CountTiles counts={message.counts} />

      <section aria-label="Message" className={cn(CARD, 'px-4 py-4')}>
        <MessageBody body={message.body} />
        <p className="mt-4 border-t border-zinc-200 pt-3 text-xs break-words text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
          Replies go to {message.replyTo}.
        </p>
      </section>

      <section aria-labelledby="recipients" className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <h2 id="recipients" className="text-base font-semibold tracking-tight">
            Who got it <span className="font-normal text-zinc-500 tabular-nums dark:text-zinc-400">{message.recipients.length}</span>
          </h2>
          <RefreshButton />
        </div>
        <ul className={cn(CARD, 'divide-y divide-zinc-200 overflow-hidden dark:divide-zinc-800')}>
          {message.recipients.map((recipient) => {
            const note = deliveryNote(recipient);
            return (
              <li key={recipient.id} className="flex min-h-12 items-center gap-3 px-3 py-2.5 sm:px-4">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-medium break-words text-zinc-900 dark:text-zinc-50">{recipient.vendorName}</span>
                  {note ? <span className="text-xs break-words text-zinc-500 dark:text-zinc-400">{note}</span> : null}
                </span>
                <DeliveryPill status={recipient.status} />
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Opened is a best guess: some mail apps hide it, so a vendor can read your email and still show as Delivered.
        </p>
      </section>
    </>
  );
}
