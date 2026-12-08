import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Reply } from 'lucide-react';
import { requireOrganizer } from '@/lib/organizer';
import { vendorMessage } from '@/lib/marketMessages';
import { TimeAgo } from '@/components/admin/bits';
import { buttonVariants } from '@/components/ui/button';
import { CARD, MessageBody } from '@/components/organizer/messages/bits';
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
      <Link href="/vendor/messages" className={cn(buttonVariants({ variant: 'ghost' }), '-ml-3 h-11 w-fit text-zinc-600 dark:text-zinc-400')}>
        <ArrowLeft aria-hidden="true" />
        All messages
      </Link>
      <article className={cn(CARD, 'px-4 py-4 sm:px-6 sm:py-5')}>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          From {message.marketName} · <TimeAgo date={message.createdAt} />
        </p>
        <h1 className="mt-1 text-xl font-semibold tracking-tight break-words">{message.subject}</h1>
        <MessageBody body={message.body} className="mt-4" />
      </article>
      <a href={reply} className={cn(buttonVariants(), 'h-12 w-full bg-green-700 text-base text-white hover:bg-green-800 sm:h-11 sm:w-fit sm:text-sm dark:bg-green-700 dark:hover:bg-green-600')}>
        <Reply aria-hidden="true" />
        Reply by email
      </a>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        Your reply goes straight to the market&apos;s organizer.{' '}
        {message.emailOn ? 'This market also emails you its messages.' : 'You turned off email from this market, so its messages only show up here.'} Change
        that under{' '}
        <Link href="/vendor/messages#market-emails" className="font-medium text-green-700 underline underline-offset-2 dark:text-green-400">
          Messages
        </Link>
        .
      </p>
    </div>
  );
}
