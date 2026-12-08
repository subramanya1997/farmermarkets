import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { getPublishedMarket, requireOrganizer } from '@/lib/organizer';
import { messageDesk } from '@/lib/marketMessages';
import { findStarter } from '@/lib/messageRules';
import { MessageComposer } from '@/components/organizer/messages/MessageComposer';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'New message',
  robots: { index: false, follow: false },
};

export default async function NewMessagePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ starter?: string | string[] }>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const user = await requireOrganizer(`/dashboard/markets/${slug}/messages/new`);
  const market = await getPublishedMarket(slug);
  if (!market) notFound();
  const desk = await messageDesk(user, market);
  if (!desk) notFound();
  // Nothing to compose for: the list page explains why.
  if (desk.candidates.length === 0 || desk.paused || desk.sentToday >= desk.dailyCap) redirect(`/dashboard/markets/${market.slug}/messages`);

  const starter = findStarter(Array.isArray(query.starter) ? query.starter[0] : query.starter);

  return (
    <div className="mx-auto flex max-w-2xl min-w-0 flex-col gap-4">
      <header className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight break-words">{starter ? starter.label : 'New message'}</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">To vendors at {market.name}</p>
      </header>
      <MessageComposer
        key={starter?.id ?? 'custom'}
        slug={market.slug}
        marketName={market.name}
        replyTo={desk.replyTo}
        candidates={desk.candidates}
        facets={desk.facets}
        start={
          starter
            ? { starter: starter.id, subject: starter.subject(market.name), body: starter.body(market.name), audience: starter.audience }
            : { subject: '', body: '', audience: { type: 'approved' } }
        }
      />
    </div>
  );
}
