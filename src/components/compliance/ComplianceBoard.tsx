'use client';

import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronRight, Loader2, Mail, Search, Store, Users } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { askForDocumentsAction } from '@/app/(app)/dashboard/markets/[slug]/vendors/paperwork/actions';
import type { BoardVendor, ComplianceBoard as Board } from '@/lib/compliance';
import { COMPLIANCE_BUCKETS, bucketOf, needsVendor, type ComplianceBucket } from '@/lib/complianceRules';
import { PRODUCT_LABELS } from '@/components/organizer/editor/labels';
import { cn } from '@/lib/utils';
import { BUCKETS, BucketPill, EmptyPanel, STATE_TEXT_TONE, organizerStateText } from './bits';

type Filter = 'all' | ComplianceBucket;

const CHIP =
  'h-10 shrink-0 rounded-full bg-white px-3.5 text-sm text-zinc-700 hover:bg-zinc-50 hover:text-zinc-900 dark:bg-zinc-950 dark:text-zinc-300 ' +
  'focus-visible:border-green-700 focus-visible:ring-green-600/40 ' +
  'data-[state=on]:border-green-700 data-[state=on]:bg-green-700 data-[state=on]:text-white data-[state=on]:hover:bg-green-800 dark:data-[state=on]:border-green-600';

function productsLabel(products: readonly string[]): string {
  return products
    .map((code) => PRODUCT_LABELS[code as keyof typeof PRODUCT_LABELS])
    .filter(Boolean)
    .join(', ');
}

/**
 * Every vendor at the market by how their paperwork stands, worst first.
 * Filter by status, search by name, open a vendor to review, or ask for what
 * is owed with one tap.
 */
export function ComplianceBoard({ slug, board }: { slug: string; board: Board }) {
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return board.vendors.filter(
      (vendor) =>
        (filter === 'all' || vendor.buckets.includes(filter)) &&
        (!needle || vendor.name.toLowerCase().includes(needle) || productsLabel(vendor.products).toLowerCase().includes(needle)),
    );
  }, [board.vendors, filter, query]);

  if (board.vendors.length === 0) {
    return (
      <EmptyPanel icon={<Users aria-hidden="true" />} title="No vendors yet">
        Vendors who apply to your market show up here with how their paperwork stands.
      </EmptyPanel>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400" />
        <Input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search vendors"
          aria-label="Search vendors"
          className="h-11 bg-white pl-9 dark:bg-zinc-950"
        />
      </div>

      {/* One row of chips that scrolls sideways on a phone, so the list starts high on the screen. */}
      <div className="-mx-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
        <ToggleGroup
          type="single"
          variant="outline"
          spacing={2}
          value={filter}
          onValueChange={(value) => setFilter((value || 'all') as Filter)}
          aria-label="Filter by status"
          className="w-max"
        >
          <ToggleGroupItem value="all" className={CHIP}>
            All <span className="tabular-nums opacity-70">{board.vendors.length}</span>
          </ToggleGroupItem>
          {COMPLIANCE_BUCKETS.map((bucket) => (
            <ToggleGroupItem key={bucket} value={bucket} className={CHIP} disabled={board.counts[bucket] === 0 && filter !== bucket}>
              {BUCKETS[bucket].label} <span className="tabular-nums opacity-70">{board.counts[bucket]}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      {shown.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-300 px-4 py-6 text-center text-sm text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
          No vendors match. Clear the search or pick another status.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((vendor) => (
            <li key={vendor.applicationId}>
              <VendorCard slug={slug} vendor={vendor} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function VendorCard({ slug, vendor }: { slug: string; vendor: BoardVendor }) {
  const router = useRouter();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [asking, startAsking] = useTransition();
  const href = `/dashboard/markets/${slug}/vendors/${vendor.applicationId}`;
  const sells = productsLabel(vendor.products);
  // What needs someone, first; the good ones collapse into one line.
  const open = vendor.lines.filter((line) => bucketOf(line.state) !== 'ok' && line.state !== 'optional');
  const good = vendor.lines.filter((line) => line.state === 'ok').length;
  const owedLines = vendor.lines.filter((line) => needsVendor(line.state));
  const owed = owedLines.length;
  const askLabel = owed > 1 ? `Ask for all ${owed}` : owedLines[0]?.state === 'missing' ? 'Ask for it' : 'Ask for a new copy';

  function ask() {
    setResult(null);
    startAsking(async () => {
      try {
        const response = await askForDocumentsAction(slug, vendor.applicationId);
        setResult({ ok: response.ok, text: response.ok ? (response.message ?? 'Asked.') : response.error });
        if (response.ok) router.refresh();
      } catch {
        setResult({ ok: false, text: 'That did not go through. Check your connection and try again.' });
      }
    });
  }

  return (
    <article className="rounded-xl border border-zinc-200 bg-white p-3 shadow-xs sm:p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-start gap-3">
        <div className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-zinc-200 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-800">
          {vendor.coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={vendor.coverUrl} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
          ) : (
            <Store aria-hidden="true" className="size-5 text-zinc-400" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
            <h3 className="min-w-0 text-base leading-6 font-semibold break-words text-zinc-900 dark:text-zinc-50">
              <Link href={href} className="hover:underline">
                {vendor.name}
              </Link>
            </h3>
            <BucketPill bucket={vendor.buckets[0]} />
          </div>
          <p className="text-sm break-words text-zinc-600 dark:text-zinc-400">
            {[sells, vendor.listed ? null : 'Application waiting'].filter(Boolean).join(' · ') || 'No products listed'}
          </p>
        </div>
      </div>

      <ul className="mt-3 flex flex-col gap-1 text-sm">
        {open.map((line) => (
          <li key={line.key} className="break-words">
            <span className="font-medium text-zinc-900 dark:text-zinc-100">{line.label}</span>{' '}
            <span className={STATE_TEXT_TONE[line.state]}>{organizerStateText(line.state, line.expiresOn)}</span>
          </li>
        ))}
        {good > 0 || vendor.lines.length === 0 ? (
          <li className="text-zinc-600 dark:text-zinc-400">
            {vendor.lines.length === 0
              ? 'None of your rules apply to what they sell.'
              : open.length === 0
                ? `${good === 1 ? 'Their one document is' : `All ${good} documents are`} good.`
                : `${good} more ${good === 1 ? 'is' : 'are'} good.`}
          </li>
        ) : null}
      </ul>

      <div className="mt-3 flex items-center gap-2">
        {owed > 0 ? (
          <Button type="button" variant="outline" onClick={ask} disabled={asking || vendor.askable === 0} className="h-11 min-w-0 flex-1 sm:h-9 sm:flex-none">
            {asking ? <Loader2 aria-hidden="true" className="animate-spin" /> : <Mail aria-hidden="true" />}
            {vendor.askable === 0 ? 'Asked today' : askLabel}
            <span className="sr-only"> from {vendor.name}</span>
          </Button>
        ) : null}
        <Link href={href} className={cn(buttonVariants({ variant: owed > 0 ? 'ghost' : 'outline' }), cn('h-11 sm:h-9', owed > 0 ? 'shrink-0' : 'w-full sm:w-auto'))}>
          {vendor.buckets.includes('waiting') ? 'Review' : 'Open'}
          <span className="sr-only"> {vendor.name}</span>
          <ChevronRight aria-hidden="true" />
        </Link>
      </div>
      {result ? (
        <p role="status" className={cn('mt-2 text-sm font-medium', result.ok ? 'text-green-800 dark:text-green-300' : 'text-red-700 dark:text-red-400')}>
          {result.text}
        </p>
      ) : null}
    </article>
  );
}
