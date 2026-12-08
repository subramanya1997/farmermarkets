import type { Metadata } from 'next';
import Link from 'next/link';
import { firstParam } from '@/components/organizer/auth/nextPath';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { SITE_FRAME } from '@/lib/ui';
import { marketForEmailToken } from '@/lib/marketMessages';
import { stopMarketEmailsAction } from './actions';

export const metadata: Metadata = {
  title: 'Market emails',
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

const TEXT_LINK = 'font-medium text-green-700 underline underline-offset-2 hover:text-green-800 dark:text-green-400 dark:hover:text-green-300';

/**
 * Where the "Stop emails from this market" link in an organizer's message
 * lands. With `?token=` it asks first; the button runs
 * `stopMarketEmailsAction`, which sends people back with `?status=stopped`,
 * or `?status=unavailable` when the database could not be reached.
 */
export default async function MarketEmailsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const status = firstParam(params.status);
  const stopped = status === 'stopped';
  const rawToken = firstParam(params.token) ?? '';
  const token = !status && /^[A-Za-z0-9_-]{20,100}$/.test(rawToken) ? rawToken : null;
  const marketName = token ? await marketForEmailToken(token).catch(() => null) : null;

  return (
    <div className="flex min-h-[calc(100vh-4rem)] flex-col">
      <section className="w-full bg-gradient-to-b from-green-50 to-white py-10 sm:py-14 dark:from-green-900/20 dark:to-zinc-950">
        <div className={SITE_FRAME}>
          <div className="mx-auto max-w-xl">
            {token ? (
              <>
                <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Stop emails from {marketName ?? 'this market'}?</h1>
                <p className="mt-3 text-zinc-600 dark:text-zinc-400">
                  You will stop getting emails this market sends through Farmer Markets, closure notices included. Its messages still
                  show up in your vendor dashboard, and you can turn the emails back on there.
                </p>
                {/* A server action carries the token, so the page has no hidden field and still works without JavaScript. */}
                <form action={stopMarketEmailsAction.bind(null, token)} className="mt-6">
                  <Button type="submit" className="h-11 w-full rounded-full bg-green-700 px-5 text-white hover:bg-green-800 sm:w-auto">
                    Stop these emails
                  </Button>
                </form>
              </>
            ) : (
              <>
                <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{stopped ? 'Emails stopped' : 'That did not work'}</h1>
                {stopped ? (
                  <p className="mt-3 text-zinc-600 dark:text-zinc-400">
                    That market will not email you through Farmer Markets any more. You can still read its messages, and turn the emails
                    back on, in your{' '}
                    <Link href="/vendor/messages" rel="nofollow" className={TEXT_LINK}>
                      vendor dashboard
                    </Link>
                    .
                  </p>
                ) : (
                  <p className="mt-3 text-zinc-600 dark:text-zinc-400">
                    We could not stop those emails just now. Please open the link in the email again in a few minutes.
                  </p>
                )}
                <p className="mt-6">
                  <Link
                    href="/"
                    className={cn(buttonVariants({ variant: 'outline' }), 'h-11 rounded-full border-green-600 px-4 text-green-700 hover:bg-green-50 dark:text-green-400 dark:hover:bg-green-950')}
                  >
                    Farmer Markets home
                  </Link>
                </p>
              </>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
