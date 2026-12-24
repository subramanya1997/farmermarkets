import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronRight, CloudRain, FileText, Hand, Mail, PenLine, Sun, Users } from 'lucide-react';
import { getPublishedMarket, requireOrganizer } from '@/lib/organizer';
import { messageDesk } from '@/lib/marketMessages';
import { MESSAGE_STARTERS, audienceMembers, type MessageStarter } from '@/lib/messageRules';
import { TimeAgo } from '@/components/admin/bits';
import { FormAlert } from '@/components/organizer/auth/FormBits';
import { buttonVariants } from '@/components/ui/button';
import { CARD, MessagesEmpty, countsLine } from '@/components/organizer/messages/bits';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Messages',
  robots: { index: false, follow: false },
};

const STARTER_ICONS: Record<MessageStarter['id'], typeof Mail> = {
  'weather-closed': CloudRain,
  'weekly-reminder': Sun,
  welcome: Hand,
  paperwork: FileText,
};

const PRIMARY = 'h-12 w-full bg-green-700 px-5 text-base text-white hover:bg-green-800 sm:h-11 sm:w-auto sm:text-sm dark:bg-green-700 dark:hover:bg-green-600';

export default async function MarketMessagesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const user = await requireOrganizer(`/dashboard/markets/${slug}/messages`);
  const market = await getPublishedMarket(slug);
  if (!market) notFound();
  const desk = await messageDesk(user, market);
  if (!desk) notFound();

  const base = `/dashboard/markets/${market.slug}/messages`;
  const place = [market.city, market.state].filter(Boolean).join(', ');
  const anyone = desk.candidates.length > 0;
  const left = Math.max(0, desk.dailyCap - desk.sentToday);
  const canSend = anyone && !desk.paused && left > 0;

  return (
    <div className="mx-auto flex max-w-3xl min-w-0 flex-col gap-5">
      <header className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight break-words">
          <span className="sr-only">Messages to vendors at </span>
          {market.name}
        </h1>
        {place ? <p className="text-sm text-zinc-600 dark:text-zinc-400">{place}</p> : null}
      </header>

      {desk.paused ? (
        <FormAlert tone="info">
          Messages are paused.{desk.paused.reason ? ` Reason: ${desk.paused.reason}.` : ''} Contact us to resume.
        </FormAlert>
      ) : null}

      {!anyone ? (
        <MessagesEmpty
          icon={<Users aria-hidden="true" className="size-6" />}
          title="No vendors to message yet"
          action={
            <Link href={`/dashboard/markets/${market.slug}/vendors`} className={cn(buttonVariants({ variant: 'outline' }), 'h-11')}>
              Open vendors
            </Link>
          }
        >
          Share your application link to get started.
        </MessagesEmpty>
      ) : (
        <>
          {canSend ? (
            <>
              <Link href={`${base}/new`} className={cn(buttonVariants(), PRIMARY)}>
                <PenLine aria-hidden="true" />
                Write a message
              </Link>

              <details>
                <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-medium">Message templates</summary>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {MESSAGE_STARTERS.map((starter) => {
                    const Icon = STARTER_ICONS[starter.id];
                    const reach = audienceMembers(starter.audience, desk.candidates).length;
                    const content = (
                      <>
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-green-50 text-green-700 dark:bg-green-950/50 dark:text-green-400">
                          <Icon aria-hidden="true" className="size-5" />
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">{starter.label}</span>
                          <span className="text-sm text-zinc-600 dark:text-zinc-400">
                            {reach > 0 ? starter.hint : starter.id === 'paperwork' ? 'No missing paperwork.' : 'No approved vendors yet.'}
                          </span>
                        </span>
                      </>
                    );
                    return (
                      <li key={starter.id}>
                        {reach === 0 ? (
                          <div className={cn(CARD, 'flex min-h-16 items-center gap-3 p-3 opacity-60')}>{content}</div>
                        ) : (
                          <Link
                            href={`${base}/new?starter=${starter.id}`}
                            className={cn(
                              CARD,
                              'flex min-h-16 items-center gap-3 p-3 outline-none hover:border-zinc-300 focus-visible:ring-2 focus-visible:ring-green-700/40 dark:hover:border-zinc-700',
                            )}
                          >
                            {content}
                            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-zinc-400" />
                          </Link>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </details>
            </>
          ) : !desk.paused ? (
            <FormAlert tone="info">
              Daily limit of {desk.dailyCap} messages reached. Try again tomorrow.
            </FormAlert>
          ) : null}
        </>
      )}

      {desk.history.length > 0 && (
        <section aria-labelledby="sent" className="flex flex-col gap-3">
          <h2 id="sent" className="text-base font-semibold tracking-tight">
            Sent <span className="font-normal text-zinc-500 tabular-nums dark:text-zinc-400">{desk.history.length}</span>
          </h2>
          <ul className={cn(CARD, 'divide-y divide-zinc-200 overflow-hidden dark:divide-zinc-800')}>
            {desk.history.map((message) => (
              <li key={message.id}>
                <Link
                  href={`${base}/${message.id}`}
                  className="flex min-h-16 items-center gap-3 px-3 py-3 outline-none hover:bg-zinc-50 focus-visible:bg-zinc-50 sm:px-4 dark:hover:bg-zinc-800/60 dark:focus-visible:bg-zinc-800/60"
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-sm font-semibold break-words text-zinc-900 dark:text-zinc-50">{message.subject}</span>
                    <span className="text-sm text-zinc-600 dark:text-zinc-400">
                      {message.audienceLabel} · <TimeAgo date={message.createdAt} />
                    </span>
                    <span className="text-sm text-zinc-600 dark:text-zinc-400">{countsLine(message.counts)}</span>
                  </span>
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-zinc-400" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {anyone ? (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Replies go to {desk.replyTo}. {left} of {desk.dailyCap} messages left today.
        </p>
      ) : null}
    </div>
  );
}
