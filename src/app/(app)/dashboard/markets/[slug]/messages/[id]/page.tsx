import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getPublishedMarket, requireOrganizer } from '@/lib/organizer';
import { marketMessageDetail } from '@/lib/marketMessages';
import { TimeAgo } from '@/components/admin/bits';
import { FormAlert } from '@/components/organizer/auth/FormBits';
import { SentMessage } from '@/components/organizer/messages/SentMessage';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Sent message',
  robots: { index: false, follow: false },
};

export default async function SentMessagePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; id: string }>;
  searchParams: Promise<{ sent?: string | string[] }>;
}) {
  const { slug, id } = await params;
  const { sent } = await searchParams;
  const user = await requireOrganizer(`/dashboard/markets/${slug}/messages/${id}`);
  const market = await getPublishedMarket(slug);
  if (!market) notFound();
  const message = await marketMessageDetail(user, market, id);
  if (!message) notFound();

  return (
    <div className="mx-auto flex max-w-2xl min-w-0 flex-col gap-4">
      {sent ? <FormAlert tone="success">Sent. Delivery details may take a few minutes.</FormAlert> : null}
      <SentMessage
        message={message}
        meta={
          <>
            {market.name} · {message.audienceLabel} · <TimeAgo date={message.createdAt} />
          </>
        }
      />
    </div>
  );
}
