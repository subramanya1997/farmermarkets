import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Check, ChevronRight, FileText, MapPin, QrCode, Receipt, Carrot, Store } from 'lucide-react';
import { StartForm, type StartMarket } from '@/components/vendor/StartForm';
import { SuggestedList } from '@/components/vendor/SuggestedMarkets';
import { getPublishedMarket, isAdmin, requireOrganizer } from '@/lib/organizer';
import { adminVendors, getChecklist, vendorPreview } from '@/lib/vendors';
import { VendorPreviewPicker } from '@/components/admin/VendorPreviewPicker';
import { MAX_START_MARKETS } from '@/lib/vendorProfile';
import { absoluteUrl } from '@/lib/site';
import type { MarketRef, VendorOverview } from '@/lib/vendors';
import { buttonVariants } from '@/components/ui/button';
import { Callout, LINK, NoteFrom, plural } from '@/components/vendor/bits';
import { cn } from '@/lib/utils';
import { vendorNeeds } from '@/lib/compliance';
import { cachedVendorOverview, documentFixHref, needsDocument } from './_lib/overview';
import { vendorSalesDesk } from './sales/_lib/desk';
import { formatMarketDay } from '@/lib/offeringDays';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Vendor',
  robots: { index: false, follow: false },
};

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? '';
}

type StepTone = 'done' | 'attention' | 'waiting' | 'todo';

interface Step {
  href: string;
  title: string;
  icon: ReactNode;
  status: string;
  tone: StepTone;
  detail?: ReactNode;
}

function profileStep(overview: VendorOverview): Step {
  const base = { href: '/vendor/profile', title: 'Your profile', icon: <Store /> };
  switch (overview.state) {
    case 'none':
      return { ...base, status: 'Not started', tone: 'todo' };
    case 'draft':
      return { ...base, status: 'Draft. Not sent for review yet.', tone: 'todo' };
    case 'pending':
      return {
        ...base,
        status: overview.live ? 'Live. Your changes are waiting for review.' : 'Waiting for review. You can keep adding to it.',
        tone: 'waiting',
      };
    case 'approved':
      return { ...base, status: overview.suspended ? 'Approved, but taken down' : 'Live', tone: overview.suspended ? 'attention' : 'done' };
    case 'rejected':
      return {
        ...base,
        status: overview.live ? 'Live. Your last changes need a fix.' : 'Needs a fix before it can go live',
        tone: 'attention',
        detail: overview.reviewNote ? <NoteFrom who="Note from our team">{overview.reviewNote}</NoteFrom> : undefined,
      };
  }
}

function marketsStep(overview: VendorOverview): Step {
  const base = { href: '/vendor/markets', title: 'Your markets', icon: <MapPin /> };
  const open = overview.applications.filter(
    (application) =>
      application.market && !application.past && (application.status === 'pending' || application.status === 'approved' || application.status === 'waitlisted'),
  );
  // Approved for a season that has not started is good news, but not a listing yet.
  const listed = open.filter((application) => application.status === 'approved' && application.season?.status !== 'upcoming').length;
  const waiting = open.filter((application) => application.status === 'pending').length;
  const inLine = open.filter((application) => application.status === 'waitlisted').length;
  const missing = overview.applications.filter(needsDocument).length;
  const reopened = overview.applications.filter((application) => application.reapply).length;
  if (reopened > 0) {
    return {
      ...base,
      status: reopened === 1 ? 'A market you sell at opened its next season. Apply again with one tap.' : `${reopened} markets you sell at opened their next season. Apply again with one tap.`,
      tone: 'attention',
    };
  }
  if (open.length === 0) {
    return { ...base, status: 'Add the markets you sell at.', tone: 'todo' };
  }
  const parts = [
    listed ? `Listed at ${plural(listed, 'market', 'markets')}` : null,
    waiting ? `${waiting} waiting` : null,
    inLine ? `${inLine} on a wait-list` : null,
  ].filter(Boolean);
  if (parts.length === 0) parts.push('Approved for next season');
  if (missing > 0) {
    return {
      ...base,
      // One market waiting on a document: go straight to its document list.
      href: documentFixHref(overview.applications),
      status: `${parts.join(', ')}. ${missing === 1 ? '1 needs a document.' : `${missing} need a document.`}`,
      tone: 'attention',
    };
  }
  // Markets only hear about an application once the vendor's page is approved.
  const held = open.some((application) => application.waitingOnProfile);
  return {
    ...base,
    status: `${parts.join(', ')}.${held ? ' Markets see your application once we approve your page.' : ''}`,
    tone: listed > 0 && waiting === 0 ? 'done' : 'waiting',
  };
}

function documentsStep(overview: VendorOverview, owed: number): Step {
  const base = { href: '/vendor/documents', title: 'Your documents', icon: <FileText /> };
  const count = overview.documents.length;
  // Something a market is waiting on (missing, expired, running out) comes before the locker count.
  if (owed > 0) {
    return { ...base, status: owed === 1 ? 'A market needs 1 thing from you.' : `Your markets need ${owed} things from you.`, tone: 'attention' };
  }
  const expired = overview.documents.filter((document) => document.expired).length;
  if (count === 0) {
    return {
      ...base,
      status: overview.documentsEnabled
        ? 'Only if a market asks for a permit or insurance.'
        : 'Document uploads are coming soon.',
      tone: 'todo',
    };
  }
  return {
    ...base,
    status: `${plural(count, 'document', 'documents')} in your locker${expired ? `, ${expired} expired` : ''}.`,
    tone: expired ? 'attention' : 'done',
  };
}

/**
 * Markets picked on the start screen that did not get an application (the
 * start form sends the slugs that failed along when it lands here), as names.
 */
async function skippedMarkets(raw: string | string[] | undefined, overview: VendorOverview): Promise<string[]> {
  if (typeof raw !== 'string' || !raw) return [];
  const slugs = [...new Set(raw.toLowerCase().split(','))].filter((slug) => /^[a-z0-9-]{1,200}$/.test(slug)).slice(0, MAX_START_MARKETS);
  const applied = new Set(overview.applications.flatMap((application) => (application.market && application.status !== 'withdrawn' ? [application.market.id] : [])));
  const markets = await Promise.all(slugs.map(async (slug) => ({ slug, market: await getPublishedMarket(slug) })));
  // Only real markets are named, so a made-up link cannot put its own words on the page.
  return markets.flatMap(({ market }) => (market && !applied.has(market.id) ? [market.name] : []));
}

/** A market named in the link that brought the vendor here, if it takes applications. */
async function linkedMarket(raw: string | string[] | undefined): Promise<StartMarket | null> {
  const slug = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (!/^[a-z0-9-]{1,200}$/.test(slug)) return null;
  const market = await getPublishedMarket(slug);
  if (!market) return null;
  const checklist = await getChecklist(market.id);
  if (!checklist.settings.accepting) return null;
  return { slug: market.slug, name: market.name, city: market.city || undefined, state: market.state || undefined };
}

export default async function VendorHomePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireOrganizer('/vendor');
  const [overview, preview] = await Promise.all([cachedVendorOverview(user), vendorPreview(user)]);
  const name = preview ? '' : firstName(user.name);
  // Admins outside a preview get a picker, like the organizer preview on /dashboard.
  const picker = isAdmin(user) && !preview ? <VendorPreviewPicker vendors={await adminVendors()} /> : null;
  const business = overview.live?.name || overview.draft.name;
  const params = await searchParams;

  // Never sent a profile: the whole start is one screen.
  if (overview.state === 'none' || overview.state === 'draft') {
    const applied = overview.applications.flatMap((application) =>
      application.market && application.status !== 'withdrawn' ? [application.market.slug] : [],
    );
    const linked = await linkedMarket(params.market);
    const picked = [...(linked ? [linked] : []), ...overview.suggestedMarkets.map(({ slug, name: marketName, city, state }) => ({ slug, name: marketName, city, state }))];
    const initialMarkets = [...new Map(picked.filter((market) => !applied.includes(market.slug)).map((market) => [market.slug, market])).values()].slice(0, MAX_START_MARKETS);
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        {picker}
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Start your vendor page</h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">Your name, what you sell and where. That is all we need to begin.</p>
        </div>
        <StartForm initialName={overview.draft.name} initialProducts={overview.draft.products} initialMarkets={initialMarkets} appliedSlugs={applied} />
      </div>
    );
  }

  // Documents only matter once a market asks for one, or the vendor already keeps some.
  const asked = overview.applications.some((application) => application.progress.active > 0 && (application.status === 'pending' || application.status === 'approved'));
  const listed = overview.applications.some((application) => application.market && application.status === 'approved');
  // Market days in the last week with no sales entry yet: a gentle nudge, one line each.
  const salesDesk = listed ? await vendorSalesDesk(user) : null;
  const salesOpen = salesDesk?.markets.some((entry) => entry.open) ?? false;
  const unreported = salesDesk?.markets.filter((entry) => entry.askDay) ?? [];
  // The weekly jobs show up here the moment they unlock, not only in the menu.
  const owed = (await vendorNeeds(user)).total;
  const steps: Step[] = [
    profileStep(overview),
    marketsStep(overview),
    ...(asked || owed > 0 || overview.documents.length > 0 ? [documentsStep(overview, owed)] : []),
    ...(listed
      ? [
          {
            href: '/vendor/offerings',
            title: 'This week',
            icon: <Carrot />,
            status: 'Tell shoppers what you are bringing to market.',
            tone: 'todo' as const,
          },
        ]
      : []),
    ...(salesOpen
      ? [
          {
            href: '/vendor/sales',
            title: 'Your sales',
            icon: <Receipt />,
            status: 'Add what you sold after each market day. Only you and the market see it.',
            tone: 'todo' as const,
          },
        ]
      : []),
    ...(overview.publicPath
      ? [
          {
            href: '/vendor/footprint',
            title: 'Your QR code',
            icon: <QrCode />,
            status: 'Print it for your stall so shoppers can follow you.',
            tone: 'todo' as const,
          },
        ]
      : []),
  ];
  const thin = overview.draft.photos.length === 0 && !overview.draft.description;
  const skipped = await skippedMarkets(params.picked, overview);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {picker}
      <div>
        {/* The business name leads: invited accounts carry it as the account name too. */}
        <h1 className="text-2xl font-semibold tracking-tight break-words">{business || (name ? `Hi, ${name}` : 'Welcome back')}</h1>
      </div>

      {overview.suspended ? (
        <Callout tone="problem" title="Your public page is taken down">
          Shoppers cannot see your profile or your market listings right now. If you think this is a mistake, reply to the email we sent you.
        </Callout>
      ) : null}

      {overview.state === 'pending' && !overview.live ? (
        <Callout tone="success" title="You are in. We are checking your page.">
          We email you when it is live, usually within two business days.
          {thin ? (
            <>
              {' '}
              While you wait,{' '}
              <Link href="/vendor/profile" className={LINK}>
                add photos and a few words about you
              </Link>
              .
            </>
          ) : null}
        </Callout>
      ) : null}

      {skipped.length > 0 ? (
        <Callout tone="problem" title={`We could not apply to ${skipped.join(', ')}`}>
          Search for {skipped.length === 1 ? 'it' : 'them'} again in{' '}
          <Link href="/vendor/markets" className={LINK}>
            Markets
          </Link>
          .
        </Callout>
      ) : null}

      {unreported.map((entry) => (
        <Callout key={entry.market.id} tone="waiting" title={`You have not reported ${formatMarketDay(entry.askDay!)} at ${entry.market.name}`}>
          It takes ten seconds, and only you and the market see it.{' '}
          <Link href={`/vendor/sales?market=${entry.market.slug}`} className={LINK}>
            Add your sales
          </Link>
        </Callout>
      ))}

      {overview.publicPath ? <LiveCard href={overview.publicPath} /> : null}

      <ol className="space-y-3" aria-label="Your setup">
        {steps.map((step, index) => (
          <li key={step.href}>
            <StepRow step={step} number={index + 1} />
          </li>
        ))}
      </ol>

      <Suggested markets={overview.suggestedMarkets} />
    </div>
  );
}

const STEP_BADGE: Record<StepTone, string> = {
  done: 'bg-green-700 text-white dark:bg-green-600',
  attention: 'bg-amber-100 text-amber-900 ring-1 ring-amber-300 dark:bg-amber-900/40 dark:text-amber-200 dark:ring-amber-700',
  waiting: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-900',
  todo: 'bg-zinc-100 text-zinc-700 ring-1 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:ring-zinc-700',
};

const STEP_STATUS: Record<StepTone, string> = {
  done: 'text-green-800 dark:text-green-300',
  attention: 'text-amber-900 dark:text-amber-200',
  waiting: 'text-zinc-700 dark:text-zinc-300',
  todo: 'text-zinc-600 dark:text-zinc-400',
};

function StepRow({ step, number }: { step: Step; number: number }) {
  return (
    <div
      className={cn(
        'rounded-xl border bg-white shadow-xs dark:bg-zinc-900',
        step.tone === 'attention' ? 'border-amber-300 dark:border-amber-800' : 'border-zinc-200 dark:border-zinc-800',
      )}
    >
      <Link
        href={step.href}
        className="flex min-h-16 items-center gap-3 rounded-xl px-4 py-3.5 hover:bg-zinc-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-green-700 sm:px-5 dark:hover:bg-zinc-800/50"
      >
        <span aria-hidden="true" className={cn('flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold', STEP_BADGE[step.tone])}>
          {step.tone === 'done' ? <Check className="size-4" /> : number}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 font-medium text-zinc-900 dark:text-zinc-50">
            <span aria-hidden="true" className="flex text-zinc-400 [&_svg]:size-4">
              {step.icon}
            </span>
            {step.title}
          </span>
          <span className={cn('mt-0.5 block text-sm break-words', STEP_STATUS[step.tone])}>{step.status}</span>
        </span>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-zinc-400" />
      </Link>
      {step.detail ? <div className="px-4 pb-4 sm:px-5">{step.detail}</div> : null}
    </div>
  );
}

function LiveCard({ href }: { href: string }) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-green-200 bg-green-50 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5 dark:border-green-900/60 dark:bg-green-950/30">
      <div className="min-w-0">
        <p className="font-medium text-green-950 dark:text-green-100">Your page is live</p>
        <p className="text-sm break-all text-green-900/80 dark:text-green-200/80">{absoluteUrl(href).replace(/^https?:\/\//, '')}</p>
      </div>
      <Link
        href={href}
        target="_blank"
        rel="noopener"
        className={cn(buttonVariants({ variant: 'outline' }), 'h-12 w-full border-green-300 bg-white text-base sm:h-10 sm:w-auto sm:text-sm dark:border-green-800 dark:bg-zinc-950')}
      >
        View your page
        <ArrowUpRight aria-hidden="true" />
        <span className="sr-only">(opens in a new tab)</span>
      </Link>
    </div>
  );
}

function Suggested({ markets }: { markets: MarketRef[] }) {
  if (markets.length === 0) return null;
  return (
    <section aria-labelledby="suggested" className="rounded-xl border border-zinc-200 bg-white shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
      <div className="px-4 pt-4 sm:px-5">
        <h2 id="suggested" className="text-base font-semibold">
          {markets.length === 1 ? 'A market you sell at' : 'Markets you sell at'}
        </h2>
        <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">From your invite. Apply to each one to be listed on its page.</p>
      </div>
      <SuggestedList markets={markets} />
    </section>
  );
}
