import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { requireAdmin } from '@/lib/organizer';
import { adminMessage } from '@/lib/marketMessages';
import { TimeAgo } from '@/components/admin/bits';
import { FormAlert } from '@/components/organizer/auth/FormBits';
import { buttonVariants } from '@/components/ui/button';
import { PauseSending } from '@/components/admin/messages/PauseSending';
import { SentMessage } from '@/components/organizer/messages/SentMessage';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Message',
  robots: { index: false, follow: false },
};

export default async function AdminMessagePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const admin = await requireAdmin();
  const message = await adminMessage(admin, id);
  if (!message) notFound();

  return (
    <div className="mx-auto flex max-w-2xl min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/admin/messages" className={cn(buttonVariants({ variant: 'ghost' }), '-ml-3 h-11 w-fit text-zinc-600 dark:text-zinc-400')}>
          <ArrowLeft aria-hidden="true" />
          All messages
        </Link>
        <PauseSending marketId={message.marketId} marketName={message.marketName} paused={Boolean(message.paused)} />
      </div>
      {message.paused ? (
        <FormAlert tone="info">Sending from this market is paused.{message.paused.reason ? ` Reason: ${message.paused.reason}.` : ''}</FormAlert>
      ) : null}
      <SentMessage
        message={message}
        meta={
          <>
            {message.marketName} · {message.senderEmail ?? 'Unknown sender'}
            {message.sentByRole === 'admin' ? ' (admin)' : ''} · {message.audienceLabel} · <TimeAgo date={message.createdAt} />
          </>
        }
      />
    </div>
  );
}
