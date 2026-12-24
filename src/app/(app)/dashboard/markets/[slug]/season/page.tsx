import { marketTimezone, marketToday } from '@/lib/marketClock';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { canReviewApplications } from '@/lib/applicationAccess';
import { getPublishedMarket, requireOrganizer } from '@/lib/organizer';
import { approvedByCategory, seasonEditor } from '@/lib/seasonsData';
import { changeoverPreview, returningVendorCount } from '@/lib/seasons';
import { categoryStandings, type ProductCode } from '@/lib/seasonRules';
import { SEASON_SWITCH, readSeasonTab, windowSentence } from '@/components/organizer/season/bits';
import { getChecklist } from '@/lib/vendors';
import { marketWeekdays } from '@/lib/seo';
import { ApplicationBuilder } from '@/components/organizer/season/ApplicationBuilder';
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
  if (!(await canReviewApplications(user, market.id))) notFound();

  const [{ current, upcoming }, { settings }] = await Promise.all([seasonEditor(market.id), getChecklist(market.id)]);
  const wantsNext = (Array.isArray(seasonParam) ? seasonParam[0] : seasonParam) === 'next';
  const season = wantsNext && upcoming ? upcoming : current;
  const which = season === upcoming ? 'next' : 'current';
  const saveProps = { slug: market.slug, seasonId: season.id, version: season.editor.version };
  const status = (value: typeof current) => {
    if (value.privateDraft) return 'Private draft';
    if (!settings.accepting) return 'All seasons paused in Checklist';
    if (value.paused) return 'Applications paused';
    const live = value.editor.published ?? value;
    const line = windowSentence(value.window, live.applicationsOpenOn, live.applicationsCloseOn);
    return value.editor.published ? `Published v${value.revision} · ${line}` : `Standard form · ${line}`;
  };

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
        <h1 className="text-2xl font-semibold tracking-tight break-words">
          <span className="sr-only">Season and application form for </span>
          {market.name}
        </h1>
      </header>

      {upcoming ? (
        <nav aria-label="Which season to edit" className="flex min-w-0 flex-wrap gap-2">
          <SeasonPill href={base} name={current.name} tag="Current" selected={which === 'current'} />
          <SeasonPill href={`${base}?season=next`} name={upcoming.name} tag="Next" selected={which === 'next'} />
        </nav>
      ) : null}

      <SeasonTabs
        initialTab={readSeasonTab(tab)}
        seasonId={season.id}
        which={which}
        summary={status(season)}
        hasDates={Boolean(season.startsOn && season.endsOn)}
        application={
          <ApplicationBuilder
            key="application"
            slug={market.slug}
            seasonId={season.id}
            season={season}
            editor={season.editor}
            marketName={market.name}
            timezone={marketTimezone(market)}
            weekdays={marketWeekdays(market)}
          />
        }
        season={
          <SeasonDetailsForm
            key="season"
            {...saveProps}
            suggestedYear={Number(marketToday(market).from.slice(0, 4)) + Number(which === 'next')}
            initial={{
              name: season.name,
              starts_on: season.startsOn ?? '',
              ends_on: season.endsOn ?? '',
              applications_open_on: season.applicationsOpenOn ?? '',
              applications_close_on: season.applicationsCloseOn ?? '',
            }}
            windowText={season.editor.legacy ? 'Saving updates the standard form immediately.' : 'Dates go live when you publish.'}
          />
        }
        form={<QuestionsEditor key="form" {...saveProps} questions={season.questions} edited={season.questionsEdited} />}
        categories={<CategoriesEditor key="categories" {...saveProps} categories={season.categories} approved={counts} />}
      >
        <NextSeasonCard
          slug={market.slug}
          currentName={current.editor.published?.name ?? current.name}
          upcoming={
            upcoming?.id
              ? {
                  id: upcoming.id,
                  name: upcoming.editor.published?.name ?? upcoming.name,
                  windowText: status(upcoming),
                  accepting: settings.accepting && upcoming.window === 'open',
                  privateDraft: upcoming.privateDraft,
                  configured: !upcoming.editor.legacy,
                  returningInvited: upcoming.returningInvited,
                }
              : null
          }
          returningCount={returningCount}
          preview={preview}
        />
      </SeasonTabs>
    </div>
  );
}

function SeasonPill({ href, name, tag, selected }: { href: string; name: string; tag: string; selected: boolean }) {
  return (
    <Link
      href={href}
      aria-current={selected ? 'page' : undefined}
      className={cn(
        SEASON_SWITCH,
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
