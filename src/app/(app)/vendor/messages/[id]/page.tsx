import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Reply } from 'lucide-react';
import { requireOrganizer } from '@/lib/organizer';
import { vendorMessage } from '@/lib/marketMessages';
import { TimeAgo } from '@/components/admin/bits';
import { PRIMARY } from '@/components/vendor/bits';
import { buttonVariants } from '@/components/ui/button';
import { MessageBody } from '@/components/organizer/messages/bits';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Message',
  robots: { index: false, follow: false },
};

export default async function VendorMessagePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireOrganizer(`/vendor/messages/${id}`);
  const message = await vendorMessage(user, id);
  if (!message) notFound();
  const reply = `mailto:${message.replyTo}?subject=${encodeURIComponent(`Re: ${message.subject}`)}`;

  return (
    <div className="mx-auto flex max-w-2xl min-w-0 flex-col gap-4">
      <article>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          From {message.marketName} · <TimeAgo date={message.createdAt} />
        </p>
        <h1 className="mt-1 text-xl font-semibold tracking-tight break-words">{message.subject}</h1>
        <MessageBody body={message.body} className="mt-4" />
      </article>
      <a href={reply} className={cn(buttonVariants(), PRIMARY)}>
        <Reply aria-hidden="true" />
        Reply by email
      </a>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        Replies go to the organizer.{' '}
        <Link href="/vendor/messages#market-emails" className="font-medium text-green-700 underline underline-offset-2 dark:text-green-400">
          Email preferences · {message.emailOn ? 'On' : 'Off'}
        </Link>
      </p>
    </div>
  );
}
