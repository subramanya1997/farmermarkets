import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { getPublishedMarket, requireOrganizer } from '@/lib/organizer';
import { marketMessageDetail } from '@/lib/marketMessages';
import { TimeAgo } from '@/components/admin/bits';
import { FormAlert } from '@/components/organizer/auth/FormBits';
import { buttonVariants } from '@/components/ui/button';
import { SentMessage } from '@/components/organizer/messages/SentMessage';
import { cn } from '@/lib/utils';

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
  const base = `/dashboard/markets/${market.slug}/messages`;

  return (
    <div className="mx-auto flex max-w-2xl min-w-0 flex-col gap-4">
      <Link href={base} className={cn(buttonVariants({ variant: 'ghost' }), '-ml-3 h-11 w-fit text-zinc-600 dark:text-zinc-400')}>
        <ArrowLeft aria-hidden="true" />
        All messages
      </Link>
      {sent ? <FormAlert tone="success">Sent. Delivery and opens fill in below over the next few minutes.</FormAlert> : null}
      <SentMessage
        message={message}
        meta={
          <>
            {message.audienceLabel} · <TimeAgo date={message.createdAt} />
          </>
        }
      />
    </div>
  );
}
