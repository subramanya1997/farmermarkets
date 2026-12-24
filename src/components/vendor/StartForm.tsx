'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { MapPin } from 'lucide-react';
import { startVendorAction } from '@/app/(app)/vendor/actions';
import { MAX_START_MARKETS, type VendorProfile } from '@/lib/vendorProfile';
import { BusinessFields, startFieldIssues, useBusinessFields } from './BusinessFields';
import { FieldErrorsContext, RemoveButton } from './fields';
import { MarketPicker } from './MarketPicker';
import { LeaveGuard } from '@/components/dashboard/LeaveGuard';
import { StickyBar, focusFirstInvalid, toErrorMap, type Notice } from './StickyBar';
import { place } from './bits';

export interface StartMarket {
  slug: string;
  name: string;
  city?: string;
  state?: string;
  directoryOnly?: boolean;
  hasForm?: boolean;
}

/**
 * The whole start on one screen: business name, what you sell, and the
 * markets you sell at. Saving the profile starts market applications.
 * Markets that require a signed form have their own next step. Photos, a description, links and documents come later.
 */
export function StartForm({
  initial,
  initialMarkets,
  appliedSlugs,
  resume,
}: {
  initial: VendorProfile;
  initialMarkets: StartMarket[];
  /** Markets this account already applied to; search shows them as done. */
  appliedSlugs: string[];
  resume?: { name: string; slug: string; href: string } | null;
}) {
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);
  const business = useBusinessFields(initial);
  const { name, products, listing } = business;
  const [showSearch, setShowSearch] = useState(false);
  const [markets, setMarkets] = useState<StartMarket[]>(initialMarkets);
  const [submitted, setSubmitted] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<Notice>(null);
  const [done, setDone] = useState(false);
  const [sending, startSending] = useTransition();

  const slugs = (list: StartMarket[]) => list.map((market) => market.slug).join(',');
  const touched =
    !!listing ||
    JSON.stringify(initial.location) !== JSON.stringify(business.location) ||
    name.trim() !== initial.name.trim() ||
    products.join(',') !== initial.products.join(',') ||
    slugs(markets) !== slugs(initialMarkets);

  const payload = {
    name: name.trim(),
    products,
    location: business.location,
    claim: business.claim,
    applicationMarket: resume?.slug,
    markets: resume ? [] : markets.map((market) => market.slug),
  };
  const errors = Object.keys(submitted).length ? toErrorMap(startFieldIssues(payload)) : submitted;

  function fail(list: { path: string; message: string }[], text: string) {
    setSubmitted(toErrorMap(list));
    setNotice({ tone: 'error', text });
    focusFirstInvalid(rootRef.current);
  }

  function submit() {
    if (sending || done) return;
    const issues = startFieldIssues(payload);
    if (issues.length) {
      const basics = issues.some(({ path }) => path === 'name' || path === 'products');
      fail(issues, basics ? 'Add your business name and what you sell.' : 'Check the highlighted details.');
      return;
    }
    setSubmitted({});
    setNotice(null);
    startSending(async () => {
      try {
        const result = await startVendorAction(payload);
        if (result.ok) {
          setDone(true);
          setNotice({ tone: 'success', text: result.message ?? 'Profile saved.' });
          // Home replaces this form with the current tasks. Markets that could not be added go
          // along in the address so it can name them; this message goes away with the form.
          const skipped = result.skippedSlugs ?? [];
          router.replace(
            resume?.href ?? result.continueTo ?? (skipped.length ? `/vendor?picked=${skipped.map(encodeURIComponent).join(',')}` : '/vendor'),
          );
          router.refresh();
        } else if (result.fieldErrors?.length) {
          fail(result.fieldErrors, result.error);
        } else {
          setNotice({ tone: 'error', text: result.error });
        }
      } catch {
        setNotice({ tone: 'error', text: 'That did not go through. Check your connection and try again.' });
      }
    });
  }

  const room = MAX_START_MARKETS - markets.length;

  return (
    <FieldErrorsContext.Provider value={errors}>
      {/* Not a <form>: Enter in the market search should never send everything. */}
      <div ref={rootRef} className="flex flex-col gap-4">
        <LeaveGuard when={touched && !done} />
        <section className="flex flex-col gap-3">
          <BusinessFields
            {...business}
            onName={(value) => {
              business.onName(value);
              setNotice(null);
            }}
            onProducts={(value) => {
              business.onProducts(value);
              setNotice(null);
            }}
          />

          {resume ? (
            <p className="text-sm">
              Next, choose dates for <strong>{resume.name}</strong>.
            </p>
          ) : (
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <h2 className="font-medium">{markets.length ? 'Applying to' : 'Apply to markets (optional)'}</h2>
                {room > 0 && markets.length > 0 && !showSearch && (
                  <Button type="button" variant="outline" onClick={() => setShowSearch(true)}>
                    + Add market
                  </Button>
                )}
              </div>
              {markets.length > 0 ? (
                <ul className="divide-y divide-zinc-200 border-y border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
                  {markets.map((market) => (
                    <li key={market.slug} className="flex min-h-14 items-center gap-2 py-1">
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium break-words text-zinc-900 dark:text-zinc-100">{market.name}</span>
                        {place(market) ? (
                          <span className="mt-0.5 flex items-center gap-1 text-sm text-zinc-500 dark:text-zinc-400">
                            <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
                            {place(market)}
                          </span>
                        ) : null}
                      </span>
                      <RemoveButton
                        label={`Remove ${market.name}`}
                        onClick={() => setMarkets((all) => all.filter((other) => other.slug !== market.slug))}
                      />
                    </li>
                  ))}
                </ul>
              ) : null}
              {room > 0 && (!markets.length || showSearch) ? (
                <MarketPicker
                  origin={business.location?.coordinates ? { ...business.location.coordinates, label: 'your business location' } : undefined}
                  categories={products}
                  label="Apply to markets"
                  hideLabel
                  appliedSlugs={appliedSlugs}
                  pickedSlugs={markets.map((market) => market.slug)}
                  onPick={(market) => {
                    setShowSearch(false);
                    setMarkets((all) => (all.some((other) => other.slug === market.slug) ? all : [...all, market]));
                    setNotice(null);
                  }}
                />
              ) : null}
            </div>
          )}
        </section>

        <StickyBar
          notice={notice}
          idle={
            resume
              ? listing
                ? 'Your listing claim is reviewed separately.'
                : 'Nothing is sent until you sign.'
              : markets.length
                ? markets.some((m) => m.directoryOnly)
                  ? 'One or more listings have no organizer. Applying also requests a public profile review.'
                  : 'Completed applications go directly to organizers.'
                : 'You can apply to markets during public profile review.'
          }
          label={
            resume
              ? 'Save and continue'
              : markets.length
                ? markets.every((m) => m.hasForm)
                  ? 'Save and continue'
                  : `Apply to ${markets.length} ${markets.length === 1 ? 'market' : 'markets'}`
                : 'Submit public profile'
          }
          busyLabel="Sending"
          busy={sending}
          disabled={done}
          onSubmit={submit}
        />
      </div>
    </FieldErrorsContext.Provider>
  );
}
