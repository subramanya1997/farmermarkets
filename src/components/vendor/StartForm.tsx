'use client';

import { useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { MapPin } from 'lucide-react';
import { startVendorAction } from '@/app/(app)/vendor/actions';
import { PRODUCT_CODES } from '@/lib/listingEdits';
import { MAX_START_MARKETS, vendorStartSchema } from '@/lib/vendorProfile';
import { BusinessFields } from './BusinessFields';
import { FieldErrorsContext, RemoveButton } from './fields';
import { MarketPicker } from './MarketPicker';
import { LeaveGuard } from '@/components/dashboard/LeaveGuard';
import { StickyBar, focusFirstInvalid, toErrorMap, type Notice } from './StickyBar';
import { place } from './bits';

type Product = (typeof PRODUCT_CODES)[number];

export interface StartMarket {
  slug: string;
  name: string;
  city?: string;
  state?: string;
}

/**
 * The whole start on one screen: business name, what you sell, and the
 * markets you sell at. One button sends the profile for review and applies to
 * every market picked. Photos, a description, links and documents come later.
 */
export function StartForm({
  initialName,
  initialProducts,
  initialMarkets,
  appliedSlugs,
}: {
  initialName: string;
  initialProducts: Product[];
  initialMarkets: StartMarket[];
  /** Markets this account already applied to; search shows them as done. */
  appliedSlugs: string[];
}) {
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);
  const [name, setName] = useState(initialName);
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [showSearch, setShowSearch] = useState(false);
  const [markets, setMarkets] = useState<StartMarket[]>(initialMarkets);
  const [submitted, setSubmitted] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<Notice>(null);
  const [done, setDone] = useState(false);
  const [sending, startSending] = useTransition();

  const slugs = (list: StartMarket[]) => list.map((market) => market.slug).join(',');
  const touched = name.trim() !== initialName.trim() || products.join(',') !== initialProducts.join(',') || slugs(markets) !== slugs(initialMarkets);

  // Errors from the last send fade out as they are fixed.
  const errors = useMemo(() => {
    const current: Record<string, string> = {};
    if (submitted.name && name.trim().length < 2) current.name = submitted.name;
    if (submitted.products && products.length === 0) current.products = submitted.products;
    return current;
  }, [submitted, name, products]);

  function fail(list: { path: string; message: string }[], text: string) {
    setSubmitted(toErrorMap(list));
    setNotice({ tone: 'error', text });
    focusFirstInvalid(rootRef.current);
  }

  function submit() {
    if (sending || done) return;
    const payload = { name: name.trim(), products, markets: markets.map((market) => market.slug) };
    const parsed = vendorStartSchema.safeParse(payload);
    if (!parsed.success) {
      fail(
        parsed.error.issues.map((issue) => ({ path: String(issue.path[0] ?? ''), message: issue.message })),
        'Add your business name and what you sell.',
      );
      return;
    }
    setSubmitted({});
    setNotice(null);
    startSending(async () => {
      try {
        const result = await startVendorAction(payload);
        if (result.ok) {
          setDone(true);
          setNotice({ tone: 'success', text: result.message ?? 'Sent for review.' });
          // Home replaces this form with the current tasks. Markets that could not be added go
          // along in the address so it can name them; this message goes away with the form.
          const skipped = result.skippedSlugs ?? [];
          router.replace(skipped.length ? `/vendor?picked=${skipped.map(encodeURIComponent).join(',')}` : '/vendor');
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
            name={name}
            products={products}
            onName={(value) => {
              setName(value);
              setNotice(null);
            }}
            onProducts={(value) => {
              setProducts(value);
              setNotice(null);
            }}
          />

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-3 text-sm">
              <h2 className="font-medium">{markets.length ? 'Applying to' : 'Apply to markets (optional)'}</h2>
              {room > 0 && markets.length > 0 && !showSearch && (
                <button
                  type="button"
                  className="min-h-10 font-medium text-green-800 hover:underline dark:text-green-300"
                  onClick={() => setShowSearch(true)}
                >
                  + Add market
                </button>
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
        </section>

        <StickyBar
          notice={notice}
          idle={markets.length ? 'Markets see your application after profile approval.' : 'We review your profile before it goes live.'}
          label={markets.length ? `Apply to ${markets.length} ${markets.length === 1 ? 'market' : 'markets'}` : 'Submit profile'}
          busyLabel="Sending"
          busy={sending}
          disabled={done}
          onSubmit={submit}
        />
      </div>
    </FieldErrorsContext.Provider>
  );
}
