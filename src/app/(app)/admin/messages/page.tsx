import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAdmin } from '@/lib/organizer';
import { adminMessages } from '@/lib/marketMessages';
import { DAILY_MESSAGE_CAP, DAILY_RECIPIENT_CAP } from '@/lib/messageRules';
import { Panel, TimeAgo } from '@/components/admin/bits';
import { PageHeader, TEXT_LINK } from '@/components/dashboard/DocBits';
import { PauseSending } from '@/components/admin/messages/PauseSending';
import { countsLine } from '@/components/organizer/messages/bits';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Messages',
  robots: { index: false, follow: false },
};

export default async function AdminMessagesPage({ searchParams }: { searchParams: Promise<{ market?: string | string[] }> }) {
  const admin = await requireAdmin();
  const query = await searchParams;
  const marketId = (Array.isArray(query.market) ? query.market[0] : query.market)?.slice(0, 200) || undefined;
  const { messages, markets } = await adminMessages(admin, marketId);
  const filtered = marketId ? markets.find((market) => market.marketId === marketId) : undefined;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Messages">
        Everything organizers have emailed their vendors through the site. Each market can send {DAILY_MESSAGE_CAP} messages and reach{' '}
        {DAILY_RECIPIENT_CAP.toLocaleString('en-US')} vendors a day. Pause a market to stop it sending.
      </PageHeader>

      <Panel title={`Markets that send (${markets.length})`}>
        {markets.length === 0 ? (
          <p className="px-4 py-3 text-sm text-zinc-500 dark:text-zinc-400">No market has sent a message yet.</p>
        ) : (
          <ul className="divide-y">
            {markets.map((market) => (
              <li key={market.marketId} className="flex flex-col gap-2 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="font-medium break-words">
                    <Link href={`/admin/messages?market=${encodeURIComponent(market.marketId)}`} className={TEXT_LINK}>
                      {market.marketName}
                    </Link>
                    {market.paused ? (
                      <span className="ml-2 rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-800 dark:border-amber-700/60 dark:bg-amber-900/30 dark:text-amber-200">
                        Paused
                      </span>
                    ) : null}
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {market.messages} {market.messages === 1 ? 'message' : 'messages'}, last <TimeAgo date={market.lastSentAt} />
                    {market.paused?.reason ? `. Paused: ${market.paused.reason}` : ''}
                  </p>
                </div>
                <div className="shrink-0">
                  <PauseSending marketId={market.marketId} marketName={market.marketName} paused={Boolean(market.paused)} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel
        title={filtered ? `Sent by ${filtered.marketName} (${messages.length})` : `Latest messages (${messages.length})`}
        action={
          marketId ? (
            <Link href="/admin/messages" className={`text-xs ${TEXT_LINK}`}>
              Show all markets
            </Link>
          ) : undefined
        }
      >
        {messages.length === 0 ? (
          <p className="px-4 py-3 text-sm text-zinc-500 dark:text-zinc-400">Nothing sent yet.</p>
        ) : (
          <ul className="divide-y">
            {messages.map((message) => (
              <li key={message.id} className="px-4 py-3 text-sm">
                <div className="flex items-baseline justify-between gap-3">
                  <Link href={`/admin/messages/${message.id}`} className={`min-w-0 font-medium break-words ${TEXT_LINK}`}>
                    {message.subject}
                  </Link>
                  <TimeAgo date={message.createdAt} className="shrink-0 text-xs text-zinc-500 dark:text-zinc-400" />
                </div>
                <p className="mt-0.5 line-clamp-2 break-words text-zinc-600 dark:text-zinc-400">{message.snippet}</p>
                <p className="mt-1 text-xs break-words text-zinc-500 dark:text-zinc-400">
                  {message.marketName} · {message.senderEmail ?? 'Unknown sender'}
                  {message.sentByRole === 'admin' ? ' (admin)' : ''} · {message.audienceLabel} · {countsLine(message.counts)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
