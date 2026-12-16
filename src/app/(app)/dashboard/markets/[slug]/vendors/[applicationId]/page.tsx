import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowUpRight, Download, FileText } from 'lucide-react';
import { getPublishedMarket, requireOrganizer } from '@/lib/organizer';
import { deskApplication, type ChecklistLine } from '@/lib/vendors';
import { attendanceLabel } from '@/lib/vendorRules';
import { buttonVariants } from '@/components/ui/button';
import { ExternalA, Fact, Facts, Muted, TimeAgo } from '@/components/admin/bits';
import { safeHttpUrl } from '@/components/admin/format';
import { TEXT_LINK } from '@/components/organizer/auth/FormBits';
import { SOCIAL_LABELS } from '@/components/organizer/editor/labels';
import { ApplicationDecision } from '@/components/organizer/vendors/ApplicationDecision';
import { DocumentDecision } from '@/components/organizer/vendors/DocumentDecision';
import { ApplicationStatusPill, ConfirmedPill, DocumentStatusPill, VendorThumb, categoryLabel, productsLabel } from '@/components/organizer/vendors/bits';
import { answerText } from '@/lib/seasonRules';
import { cn } from '@/lib/utils';
import { appliesToLabel, formatDay } from '@/components/compliance/bits';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Vendor application',
  robots: { index: false, follow: false },
};

export default async function VendorApplicationPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; applicationId: string }>;
  searchParams: Promise<{ done?: string | string[] }>;
}) {
  const [{ slug, applicationId }, { done }] = await Promise.all([params, searchParams]);
  const user = await requireOrganizer(`/dashboard/markets/${slug}/vendors/${applicationId}`);
  const market = await getPublishedMarket(slug);
  if (!market) notFound();
  const application = await deskApplication(user, market, applicationId);
  if (!application) notFound();

  const { vendor, profile } = application;
  const sells = productsLabel(vendor.products);
  const days = attendanceLabel(application.days);
  const website = safeHttpUrl(profile.website);
  const socials = profile.social_profiles.flatMap((social) => {
    const url = safeHttpUrl(social.url);
    return url ? [{ url, label: SOCIAL_LABELS[social.platform] ?? 'Link' }] : [];
  });
  const requiredNotReady = application.checklist.filter((line) => line.item.required && line.submission?.status !== 'approved').length;
  // Verdicts can still change while the vendor is waiting or selling here.
  const ended = application.season.status === 'past';
  const canDecideDocuments = !ended && (application.status === 'pending' || application.status === 'approved' || application.status === 'waitlisted');
  const category = categoryLabel(application.category);

  return (
    <div className="mx-auto flex max-w-6xl min-w-0 flex-col gap-5">
      <header className="flex min-w-0 items-center gap-3 sm:gap-4">
        <VendorThumb url={vendor.cover?.url} />
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight break-words">
            <span className="sr-only">Application from </span>
            {vendor.name}
          </h1>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-zinc-600 dark:text-zinc-400">
            <ApplicationStatusPill status={application.status} />
            {application.status === 'approved' && application.confirmed ? <ConfirmedPill /> : null}
            <span>{application.season.name}</span>
            <span>
              Applied <TimeAgo date={application.createdAt} />
            </span>
          </div>
        </div>
      </header>

      {done === 'approved' || done === 'denied' || done === 'waitlisted' ? (
        <p role="status" className="rounded-lg border border-green-200 bg-green-50 px-3 py-2.5 text-sm text-green-900 dark:border-green-800/60 dark:bg-green-950/40 dark:text-green-100">
          {done === 'approved' ? 'Approved.' : done === 'waitlisted' ? 'Put on the wait-list.' : 'Denied.'} We emailed the vendor. Here is the next
          application waiting.
        </p>
      ) : null}
      {application.status === 'pending' && !ended ? (
        <a href="#decision" className="inline-flex min-h-11 w-fit items-center text-sm font-medium text-green-700 hover:underline lg:hidden dark:text-green-400">
          Jump to decision ↓
        </a>
      ) : null}

      <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-5">
          <Card title="The vendor">
            {vendor.cover ? (
              // A plain image keeps the vendor's own crop; Blob photos are already sized for the web.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={vendor.cover.url}
                alt={vendor.cover.alt || `Photo from ${vendor.name}`}
                className="aspect-[16/9] w-full border-b border-zinc-200 object-cover dark:border-zinc-800"
              />
            ) : null}
            <Facts>
              <Fact label="What they sell">{sells || <Muted>Not given</Muted>}</Fact>
              {profile.items.length ? <Fact label="Specialties">{profile.items.join(', ')}</Fact> : null}
              {profile.description ? (
                <Fact label="About">
                  <span className="whitespace-pre-line">{profile.description}</span>
                </Fact>
              ) : null}
              {website ? (
                <Fact label="Website">
                  <ExternalA href={website} className="break-all">
                    {displayUrl(website)}
                  </ExternalA>
                </Fact>
              ) : null}
              {socials.length ? (
                <Fact label="Social">
                  <ul className="flex flex-col gap-1">
                    {socials.map((social) => (
                      <li key={social.url}>
                        <ExternalA href={social.url}>{social.label}</ExternalA>
                      </li>
                    ))}
                  </ul>
                </Fact>
              ) : null}
              {profile.phone ? (
                <Fact label="Public phone">
                  <a href={`tel:${profile.phone.replace(/[^\d+]/g, '')}`} className={TEXT_LINK}>
                    {profile.phone}
                  </a>
                </Fact>
              ) : null}
              {profile.email ? (
                <Fact label="Public email">
                  <a href={`mailto:${profile.email}`} className={cn(TEXT_LINK, 'break-all')}>
                    {profile.email}
                  </a>
                </Fact>
              ) : null}
              <Fact label="Email">
                <a href={`mailto:${application.accountEmail}`} className={cn(TEXT_LINK, 'break-all')}>
                  {application.accountEmail}
                </a>
                <span className="mt-0.5 block text-xs text-zinc-500 dark:text-zinc-400">The address they sign in with.</span>
              </Fact>
              {vendor.live ? (
                <Fact label="Public page">
                  <Link href={`/vendors/${vendor.slug}`} target="_blank" rel="noopener" className={cn(TEXT_LINK, 'inline-flex items-center gap-1')}>
                    See their page
                    <ArrowUpRight aria-hidden="true" className="size-3.5" />
                  </Link>
                </Fact>
              ) : null}
            </Facts>
          </Card>

          <Card title="The application">
            {/* Status and the applied date are in the header above. */}
            <Facts>
              {application.decidedAt ? (
                <Fact label="Decided">
                  <TimeAgo date={application.decidedAt} />
                </Fact>
              ) : null}
              <Fact label="Season">{application.season.name}</Fact>
              <Fact label="Applying as">
                {category || <Muted>No category picked</Muted>}
                {application.categoryFull && application.status !== 'approved' ? (
                  <span className="mt-0.5 block text-xs text-amber-900 dark:text-amber-200">This category is full.</span>
                ) : null}
              </Fact>
              <Fact label="Days">{days || <Muted>Not given</Muted>}</Fact>
              <Fact label="Stall">{application.stallNote ? application.stallNote : <Muted>No stall note</Muted>}</Fact>
              <Fact label="Their message">
                {application.message ? <span className="whitespace-pre-line">{application.message}</span> : <Muted>No message</Muted>}
              </Fact>
            </Facts>
          </Card>

          {application.answers.length > 0 ? (
            <Card title="Their answers">
              <Facts>
                {application.answers.map(({ question, value }) => (
                  <Fact key={question.id} label={question.label}>
                    {value === null ? (
                      <Muted>Not answered{question.required ? ' (required)' : ''}</Muted>
                    ) : (
                      <span className="break-words whitespace-pre-line">{answerText(value)}</span>
                    )}
                  </Fact>
                ))}
              </Facts>
            </Card>
          ) : null}

          <Card title="Documents">
            {application.checklist.length === 0 ? (
              <p className="px-4 py-4 text-sm text-zinc-600 dark:text-zinc-400">
                Your market does not ask this vendor for any documents.{' '}
                <Link href={`/dashboard/markets/${market.slug}/vendors/paperwork?tab=rules`} className={TEXT_LINK}>
                  Turn on rules
                </Link>
              </p>
            ) : (
              <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {application.checklist.map((line) => (
                  <DocumentLine key={line.item.id} line={line} slug={market.slug} canDecide={canDecideDocuments} />
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div id="decision" className="flex min-w-0 scroll-mt-4 flex-col gap-5 lg:sticky lg:top-6">
          <ApplicationDecision
            key={application.id}
            slug={market.slug}
            applicationId={application.id}
            vendorName={vendor.name}
            status={application.status}
            decisionNote={application.decisionNote}
            requiredNotReady={requiredNotReady}
            vendorLive={vendor.live}
            seasonName={application.season.name}
            upcoming={application.season.status === 'upcoming'}
            ended={ended}
            waitlistPlace={application.waitlistPlace}
            categoryFull={application.categoryFull}
          />
        </div>
      </div>
    </div>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0 overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
      <h2 className="border-b border-zinc-200 px-4 py-3 text-base font-semibold tracking-tight dark:border-zinc-800">{title}</h2>
      {children}
    </section>
  );
}

function DocumentLine({ line, slug, canDecide }: { line: ChecklistLine; slug: string; canDecide: boolean }) {
  const { item, submission } = line;
  return (
    <li className="flex min-w-0 flex-col gap-3 px-4 py-4">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0">
          <p className="text-sm font-semibold break-words text-zinc-900 dark:text-zinc-100">{item.label}</p>
          {item.description ? <p className="mt-0.5 text-xs break-words text-zinc-500 dark:text-zinc-400">{item.description}</p> : null}
          {item.applies_to?.length ? <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">Asked because they sell: {appliesToLabel(item.applies_to)}</p> : null}
        </div>
        <span
          className={cn(
            'shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium',
            item.required
              ? 'border-zinc-300 text-zinc-800 dark:border-zinc-600 dark:text-zinc-200'
              : 'border-zinc-200 text-zinc-500 dark:border-zinc-800 dark:text-zinc-400',
          )}
        >
          {item.required ? 'Required' : 'Optional'}
        </span>
      </div>

      {submission ? (
        <>
          <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 items-start gap-2">
              <FileText aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-zinc-500" />
              <div className="flex min-w-0 flex-col gap-1">
                <span className="text-sm break-words text-zinc-800 dark:text-zinc-200">{submission.documentLabel}</span>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <DocumentStatusPill status={submission.status} />
                  {submission.expiresOn ? (
                    <span className={cn('text-xs font-medium', submission.expired ? 'text-red-700 dark:text-red-400' : 'text-zinc-600 dark:text-zinc-400')}>
                      {submission.expired ? 'Expired' : 'Good through'} {formatDay(submission.expiresOn)}
                    </span>
                  ) : item.needs_expiry ? (
                    <span className="text-xs font-medium text-amber-900 dark:text-amber-200">No expiry date yet</span>
                  ) : null}
                </span>
              </div>
            </div>
            <a
              href={`/api/vendor/documents/${submission.documentId}`}
              className={cn(buttonVariants({ variant: 'outline' }), 'h-11 w-full shrink-0 sm:h-9 sm:w-auto')}
              aria-label={`Open ${submission.documentLabel}`}
            >
              <Download aria-hidden="true" />
              Open
            </a>
          </div>
          {submission.note ? (
            <p className="text-sm break-words whitespace-pre-line text-zinc-700 dark:text-zinc-300">
              <span className="font-medium">Your note: </span>
              {submission.note}
            </p>
          ) : null}
          {canDecide ? (
            <DocumentDecision
              slug={slug}
              submissionId={submission.id}
              status={submission.status}
              note={submission.note}
            />
          ) : null}
        </>
      ) : (
        <p className="text-sm text-zinc-500 dark:text-zinc-400">Not provided</p>
      )}
    </li>
  );
}

/** "example.com/shop" for a link's visible text. */
function displayUrl(url: string): string {
  return url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
}
