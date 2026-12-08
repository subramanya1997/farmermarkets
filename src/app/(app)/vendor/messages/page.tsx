import type { Metadata } from 'next';
import Link from 'next/link';
import { ChevronRight, Mail } from 'lucide-react';
import { requireOrganizer } from '@/lib/organizer';
import { vendorInbox } from '@/lib/marketMessages';
import { TimeAgo } from '@/components/admin/bits';
import { PageHeader } from '@/components/dashboard/DocBits';
import { CARD, MessagesEmpty } from '@/components/organizer/messages/bits';
import { MarketEmailSwitch } from '@/components/vendor/messages/MarketEmailSwitch';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Messages',
  robots: { index: false, follow: false },
};

export default async function VendorMessagesPage() {
  const user = await requireOrganizer('/vendor/messages');
  const inbox = await vendorInbox(user);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Messages">What your markets have sent you. Everything is here, even if an email went missing.</PageHeader>

      {inbox.messages.length === 0 ? (
        <MessagesEmpty icon={<Mail aria-hidden="true" className="size-6" />} title="No messages yet">
          When a market you applied to sends its vendors a note, like a weather closure or a reminder, it shows up here and in your email.
        </MessagesEmpty>
      ) : (
        <ul className={cn(CARD, 'divide-y divide-zinc-200 overflow-hidden dark:divide-zinc-800')}>
          {inbox.messages.map((message) => (
            <li key={message.id}>
              <Link
                href={`/vendor/messages/${message.id}`}
                className="flex min-h-16 items-center gap-3 px-3 py-3 outline-none hover:bg-zinc-50 focus-visible:bg-zinc-50 sm:px-4 dark:hover:bg-zinc-800/60 dark:focus-visible:bg-zinc-800/60"
              >
                <span
                  aria-hidden="true"
                  className={cn('size-2 shrink-0 rounded-full', message.unread ? 'bg-green-600' : 'bg-transparent')}
                />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex items-baseline justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                    <span className="min-w-0 truncate">{message.marketName}</span>
                    <TimeAgo date={message.createdAt} className="shrink-0" />
                  </span>
                  <span className={cn('text-sm break-words text-zinc-900 dark:text-zinc-50', message.unread ? 'font-semibold' : 'font-medium')}>
                    {message.unread ? <span className="sr-only">Unread: </span> : null}
                    {message.subject}
                  </span>
                  <span className="line-clamp-2 text-sm break-words text-zinc-600 dark:text-zinc-400">{message.snippet}</span>
                </span>
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-zinc-400" />
              </Link>
            </li>
          ))}
        </ul>
      )}

      {inbox.markets.length > 0 ? (
        <section aria-labelledby="market-emails" className="space-y-2">
          <div>
            <h2 id="market-emails" className="text-base font-semibold tracking-tight">
              Email me too
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Switch a market off and it stops emailing you, closure notices included. Its messages still show up here.
            </p>
          </div>
          <div className={cn(CARD, 'divide-y divide-zinc-200 dark:divide-zinc-800')}>
            {inbox.markets.map((market) => (
              <MarketEmailSwitch key={market.id} marketId={market.id} marketName={market.name} emailOn={market.emailOn} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
