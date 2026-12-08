import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { canManageMarket, getPublishedMarket, requireOrganizer } from '@/lib/organizer';
import { approvedByCategory, seasonsFor } from '@/lib/seasonsData';
import { changeoverPreview, returningVendorCount } from '@/lib/seasons';
import { categoryStandings, type ProductCode } from '@/lib/seasonRules';
import { TEXT_LINK } from '@/components/organizer/auth/FormBits';
import { readSeasonTab, windowSentence } from '@/components/organizer/season/bits';
import { CategoriesEditor } from '@/components/organizer/season/CategoriesEditor';
import { NextSeasonCard } from '@/components/organizer/season/NextSeasonCard';
import { QuestionsEditor } from '@/components/organizer/season/QuestionsEditor';
import { SeasonDetailsForm } from '@/components/organizer/season/SeasonDetailsForm';
import { SeasonTabs } from '@/components/organizer/season/SeasonTabs';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Season',
  robots: { index: false, follow: false },
};

const PILL =
  'inline-flex min-h-11 max-w-full min-w-0 items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-green-700/40';

export default async function SeasonPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ season?: string | string[]; tab?: string | string[] }>;
}) {
  const { slug } = await params;
  const { season: seasonParam, tab } = await searchParams;
  const user = await requireOrganizer(`/dashboard/markets/${slug}/season`);
  const market = await getPublishedMarket(slug);
  if (!market) notFound();
  if (!(await canManageMarket(user, market.id))) notFound();

  const { current, upcoming } = await seasonsFor(market.id);
  const wantsNext = (Array.isArray(seasonParam) ? seasonParam[0] : seasonParam) === 'next';
  const season = wantsNext && upcoming ? upcoming : current;
  const which = season === upcoming ? 'next' : 'current';
  // The save actions take null for the current season and the id for the upcoming one.
  const saveId = which === 'next' ? season.id : null;

  const [approved, returningCount, preview] = await Promise.all([
    approvedByCategory(season),
    returningVendorCount(current, upcoming),
    changeoverPreview(current, upcoming),
  ]);
  // Counts for every category, so a category the organizer ticks on the page shows its count too.
  const counts: Partial<Record<ProductCode, number>> = {};
  for (const standing of categoryStandings({ limited: false, allowed: [], caps: season.categories.caps }, approved)) {
    counts[standing.code] = standing.approved;
  }

  const base = `/dashboard/markets/${market.slug}/season`;

  return (
    <div className="mx-auto flex max-w-3xl min-w-0 flex-col gap-5">
      <header className="flex min-w-0 flex-col gap-1">
        <Link href={`/dashboard/markets/${market.slug}/vendors`} className={cn(TEXT_LINK, 'inline-flex min-h-11 w-fit items-center gap-1 text-sm')}>
          <ChevronLeft aria-hidden="true" className="size-4" />
          Back to vendors
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight break-words">
          <span className="sr-only">Season and application form for </span>
          {market.name}
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">Season and application form</p>
      </header>

      {upcoming ? (
        <nav aria-label="Which season to edit" className="flex min-w-0 flex-wrap gap-2">
          <SeasonPill href={base} name={current.name} tag="Current" selected={which === 'current'} />
          <SeasonPill href={`${base}?season=next`} name={upcoming.name} tag="Next" selected={which === 'next'} />
        </nav>
      ) : null}

      <NextSeasonCard
        slug={market.slug}
        currentName={current.name}
        upcoming={
          upcoming?.id
            ? {
                id: upcoming.id,
                name: upcoming.name,
                windowText: windowSentence(upcoming.window, upcoming.applicationsOpenOn, upcoming.applicationsCloseOn),
                returningInvited: upcoming.returningInvited,
              }
            : null
        }
        returningCount={returningCount}
        preview={preview}
      />

      <SeasonTabs
        initialTab={readSeasonTab(tab)}
        seasonId={season.id}
        which={which}
        season={
          <SeasonDetailsForm
            slug={market.slug}
            seasonId={saveId}
            initial={{
              name: season.name,
              starts_on: season.startsOn ?? '',
              ends_on: season.endsOn ?? '',
              applications_open_on: season.applicationsOpenOn ?? '',
              applications_close_on: season.applicationsCloseOn ?? '',
            }}
            windowText={windowSentence(season.window, season.applicationsOpenOn, season.applicationsCloseOn)}
          />
        }
        form={<QuestionsEditor slug={market.slug} seasonId={saveId} questions={season.questions} edited={season.questionsEdited} />}
        categories={<CategoriesEditor slug={market.slug} seasonId={saveId} categories={season.categories} approved={counts} />}
      />
    </div>
  );
}

function SeasonPill({ href, name, tag, selected }: { href: string; name: string; tag: string; selected: boolean }) {
  return (
    <Link
      href={href}
      aria-current={selected ? 'page' : undefined}
      className={cn(
        PILL,
        selected
          ? 'border-green-700 bg-green-700 text-white dark:border-green-600 dark:bg-green-600'
          : 'border-zinc-200 bg-white text-zinc-800 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800',
      )}
    >
      <span className="min-w-0 break-words">{name}</span>
      <span
        className={cn(
          'shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold',
          selected ? 'bg-white/20 text-white' : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400',
        )}
      >
        {tag}
      </span>
    </Link>
  );
}
